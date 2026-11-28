import json
import re
from datetime import date
from urllib.parse import urlparse

import requests

from app.core.config import settings
from app.services.receipt_storage import RECEIPTS_BUCKET


def safe_json_parse(text: str) -> dict:
    array_match = re.search(r"\[[\s\S]*\]", text)
    if array_match:
        return json.loads(array_match.group(0))
    obj_match = re.search(r"\{[\s\S]*\}", text)
    if obj_match:
        return json.loads(obj_match.group(0))
    raise ValueError("No valid JSON found")


def assert_internal_signed_url(image_url: str) -> None:
    """Refuse any URL that was not produced by this project's storage signer."""

    parsed = urlparse(image_url)
    expected_host = urlparse(settings.SUPABASE_URL).hostname
    expected_prefix = f"/storage/v1/object/sign/{RECEIPTS_BUCKET}/"
    if (
        parsed.scheme not in {"http", "https"}
        or parsed.hostname != expected_host
        or not parsed.path.startswith(expected_prefix)
        or not parsed.query
    ):
        raise ValueError("Receipt image URL is not an internal signed URL.")


def structured_receipt(text: str) -> dict:
    cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", text.strip())
    result = json.loads(cleaned)
    if isinstance(result, list):
        return {"items": result, "suggested_occurred_on": None}
    if not isinstance(result, dict) or not isinstance(result.get("items"), list):
        raise ValueError("Receipt analysis did not return items.")
    candidate = result.get("suggested_occurred_on")
    suggested = None
    if isinstance(candidate, str) and re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", candidate):
        try:
            suggested = date.fromisoformat(candidate).isoformat()
        except ValueError:
            pass
    return {"items": result["items"], "suggested_occurred_on": suggested}


def analyze_receipt(image_url: str, include_date: bool = False) -> dict | list:
    assert_internal_signed_url(image_url)

    prompt = 'Analyze and return ONLY valid JSON: [{"item": "NAME", "price": NUMBER}]'
    if include_date:
        prompt = ('Analyze and return ONLY valid JSON: {"items": [{"item": "NAME", "price": NUMBER}], '
                  '"suggested_occurred_on": "YYYY-MM-DD" or null}. Return a date only if the purchase '
                  'calendar date is legible and unambiguous. Do not infer it from other dates.')
    payload = {
        "model": "google/gemini-3-flash-preview",
        "messages": [
            {"role": "system", "content": "You analyze receipts and return JSON only."},
            {
                "role": "user",
                "content": [
                    {
                        "type": "text",
                        "text": prompt,
                    },
                    {"type": "image_url", "image_url": {"url": image_url}},
                ],
            },
        ],
    }

    response = requests.post(
        "https://openrouter.ai/api/v1/chat/completions",
        headers={"Authorization": f"Bearer {settings.OPENROUTER_API_KEY}"},
        json=payload,
        timeout=60,
        allow_redirects=False,
    )
    if 300 <= response.status_code < 400:
        raise ValueError("Receipt analysis response was redirected.")
    response.raise_for_status()
    raw_text = response.json()["choices"][0]["message"]["content"]
    return structured_receipt(raw_text) if include_date else safe_json_parse(raw_text)
