"""OpenRouter chat-completions client for the optional free-model router."""
import json

import requests
from django.conf import settings

from . import gemini


class OpenRouterError(Exception):
    pass


def extract(message, previous, today):
    if not settings.OPENROUTER_API_KEY:
        raise OpenRouterError("OPENROUTER_API_KEY সেট করা নেই")

    prompt = gemini._build_body(message, previous, today)
    system = prompt["systemInstruction"]["parts"][0]["text"]
    user = "\n\n".join(part["text"] for part in prompt["contents"][0]["parts"])
    try:
        response = requests.post(
            "https://openrouter.ai/api/v1/chat/completions",
            headers={
                "Authorization": f"Bearer {settings.OPENROUTER_API_KEY}",
                "Content-Type": "application/json",
                "X-Title": "DriveMate",
            },
            json={
                "model": settings.OPENROUTER_MODEL,
                "temperature": 0,
                "response_format": {"type": "json_object"},
                "messages": [
                    {"role": "system", "content": system},
                    {"role": "user", "content": user},
                ],
            },
            timeout=(5, settings.GEMINI_TIMEOUT_SECONDS),
        )
    except requests.RequestException as exc:
        raise OpenRouterError(f"OpenRouter network/timeout error: {type(exc).__name__}") from exc
    if response.status_code != 200:
        raise OpenRouterError(f"OpenRouter HTTP {response.status_code}")

    try:
        data = response.json()
        result = json.loads(data["choices"][0]["message"]["content"])
    except (ValueError, KeyError, IndexError, TypeError) as exc:
        raise OpenRouterError("OpenRouter বৈধ JSON ফেরত দেয়নি") from exc
    if not isinstance(result, dict):
        raise OpenRouterError("OpenRouter আউটপুট JSON object নয়")
    return result
