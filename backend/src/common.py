import json


def reply(status, data):
    """Turn Python data into an HTTP response."""
    # DynamoDB returns numbers as Decimal, so convert them to int
    return {
        "statusCode": status,
        "headers": {"content-type": "application/json"},
        "body": json.dumps(data, default=int),
    }


def read_body(event):
    try:
        body = json.loads(event.get("body") or "{}")
    except ValueError:
        return {}
    return body if isinstance(body, dict) else {}


def clean_text(value):
    return value.strip() if isinstance(value, str) else ""


def valid_qty(value):
    return type(value) is int and 0 < value <= 10000
