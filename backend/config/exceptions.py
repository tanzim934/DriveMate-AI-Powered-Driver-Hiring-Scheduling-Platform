from rest_framework.exceptions import APIException
from rest_framework.views import exception_handler


class Conflict(APIException):
    status_code = 409
    default_detail = "Conflict"
    default_code = "conflict"


def _flatten(data):
    if isinstance(data, dict):
        if "detail" in data and len(data) == 1:
            return _flatten(data["detail"])
        parts = []
        for key, val in data.items():
            msg = _flatten(val)
            parts.append(msg if key in ("non_field_errors", "detail") else f"{key}: {msg}")
        return " | ".join(parts)
    if isinstance(data, (list, tuple)):
        return " ".join(_flatten(x) for x in data)
    return str(data)


def api_exception_handler(exc, context):
    """সব error-কে {message, errors} ফরম্যাটে ফেরত দেয়, যাতে frontend সহজে দেখাতে পারে।"""
    response = exception_handler(exc, context)
    if response is not None:
        response.data = {"message": _flatten(response.data), "errors": response.data}
    return response
