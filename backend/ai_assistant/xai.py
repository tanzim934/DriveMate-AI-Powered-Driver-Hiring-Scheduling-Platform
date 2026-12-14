"""xAI Grok Responses API client. API key remains on the Django server."""
import json

import requests
from django.conf import settings

from . import gemini


class GrokError(Exception):
    pass


class GrokNotConfigured(GrokError):
    pass


def _lowercase_schema(schema):
    converted = {}
    for key, value in schema.items():
        if key == "type":
            converted[key] = value.lower()
        elif key == "properties":
            converted[key] = {name: _lowercase_schema(item) for name, item in value.items()}
        elif key == "items":
            converted[key] = _lowercase_schema(value)
        else:
            converted[key] = value
    if converted.get("type") == "object":
        converted["additionalProperties"] = False
    return converted


def extract(message, previous, today):
    if not settings.GROK_API_KEY:
        raise GrokNotConfigured("GROK_API_KEY সেট করা নেই")

    prompt = gemini._build_body(message, previous, today)
    system = prompt["systemInstruction"]["parts"][0]["text"]
    user = "\n\n".join(part["text"] for part in prompt["contents"][0]["parts"])
    try:
        response = requests.post(
            "https://api.x.ai/v1/responses",
            headers={
                "Authorization": f"Bearer {settings.GROK_API_KEY}",
                "Content-Type": "application/json",
            },
            json={
                "model": settings.GROK_MODEL,
                "store": False,
                "temperature": 0,
                "reasoning": {"effort": settings.GROK_REASONING_EFFORT},
                "input": [
                    {"role": "system", "content": system},
                    {"role": "user", "content": user},
                ],
                "text": {"format": {
                    "type": "json_schema",
                    "name": "drivemate_booking_details",
                    "schema": _lowercase_schema(gemini.RESPONSE_SCHEMA),
                    "strict": True,
                }},
            },
            timeout=(3, settings.GROK_TIMEOUT_SECONDS),
        )
    except requests.RequestException as exc:
        raise GrokError(f"Grok network/timeout error: {type(exc).__name__}") from exc
    if response.status_code != 200:
        raise GrokError(f"Grok HTTP {response.status_code}")

    try:
        data = response.json()
        text = "".join(
            part["text"]
            for item in data.get("output", []) if item.get("type") == "message"
            for part in item.get("content", []) if part.get("type") == "output_text"
        )
        result = json.loads(text)
    except (ValueError, KeyError, TypeError) as exc:
        raise GrokError("Grok বৈধ JSON ফেরত দেয়নি") from exc
    if not isinstance(result, dict):
        raise GrokError("Grok আউটপুট JSON object নয়")
    return result
