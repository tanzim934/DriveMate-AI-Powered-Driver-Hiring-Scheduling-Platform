import json

import requests
from django.conf import settings

from . import gemini


class GroqNotConfigured(Exception):
    pass


class GroqError(Exception):
    pass


def extract(message, previous, today):
    if not settings.GROQ_API_KEY:
        raise GroqNotConfigured("GROQ_API_KEY সেট করা নেই")
    body = gemini._build_body(message, previous, today)
    system = body["systemInstruction"]["parts"][0]["text"]
    user = "\n\n".join(part["text"] for part in body["contents"][0]["parts"])
    try:
        response = requests.post("https://api.groq.com/openai/v1/chat/completions",
            headers={"Authorization": f"Bearer {settings.GROQ_API_KEY}", "Content-Type": "application/json"},
            json={"model": settings.GROQ_MODEL, "temperature": 0,
                "response_format": {"type": "json_object"},
                "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}]},
            timeout=(5, settings.GEMINI_TIMEOUT_SECONDS))
    except requests.RequestException as exc:
        raise GroqError(f"Groq network/timeout error: {type(exc).__name__}") from exc
    if response.status_code != 200:
        raise GroqError(f"Groq HTTP {response.status_code}")
    try:
        data = response.json()
        result = json.loads(data["choices"][0]["message"]["content"])
    except (ValueError, KeyError, IndexError, TypeError) as exc:
        raise GroqError("Groq বৈধ JSON ফেরত দেয়নি") from exc
    if not isinstance(result, dict):
        raise GroqError("Groq আউটপুট JSON object নয়")
    return result
