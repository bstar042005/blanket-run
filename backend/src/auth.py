import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import time
import uuid

import boto3
from boto3.dynamodb.conditions import Attr

from common import clean_text, read_body, reply

dynamodb = boto3.resource("dynamodb")
users_table = dynamodb.Table(os.environ.get("USERS_TABLE", "UsersTable"))
AUTH_SECRET = os.environ.get("AUTH_SECRET", "blanket-run-dev-secret-change-in-prod")
TOKEN_TTL_SECONDS = 7 * 24 * 3600

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
PHONE_RE = re.compile(r"^[0-9+\-\s()]{7,20}$")
VALID_ROLES = {"donor", "volunteer", "shelter"}


def hash_password(password, salt=None):
    salt = salt or secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 120000).hex()
    return f"{salt}${digest}"


def verify_password(password, stored):
    try:
        salt, expected = stored.split("$", 1)
    except ValueError:
        return False
    candidate = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 120000).hex()
    return hmac.compare_digest(candidate, expected)


def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _unb64url(text: str) -> bytes:
    pad = "=" * (-len(text) % 4)
    return base64.urlsafe_b64decode(text + pad)


def create_token(user):
    header = _b64url(json.dumps({"alg": "HS256", "typ": "JWT"}).encode("utf-8"))
    payload = _b64url(json.dumps({
        "sub": user["id"],
        "email": user["email"],
        "role": user["role"],
        "name": user["name"],
        "exp": int(time.time()) + TOKEN_TTL_SECONDS,
    }).encode("utf-8"))
    sig = _b64url(hmac.new(AUTH_SECRET.encode("utf-8"), f"{header}.{payload}".encode("ascii"), hashlib.sha256).digest())
    return f"{header}.{payload}.{sig}"


def verify_token(event):
    headers = event.get("headers") or {}
    auth_header = headers.get("authorization") or headers.get("Authorization") or ""
    if not auth_header.startswith("Bearer "):
        return None
    token = auth_header[7:].strip()
    parts = token.split(".")
    if len(parts) != 3:
        return None
    header, payload, sig = parts
    expected = _b64url(hmac.new(AUTH_SECRET.encode("utf-8"), f"{header}.{payload}".encode("ascii"), hashlib.sha256).digest())
    if not hmac.compare_digest(sig, expected):
        return None
    try:
        data = json.loads(_unb64url(payload).decode("utf-8"))
    except Exception:
        return None
    if int(data.get("exp", 0)) < int(time.time()):
        return None
    return data


def public_user(user):
    return {k: v for k, v in user.items() if k != "passwordHash"}


def find_user_by_email(email):
    scan_kwargs = {"FilterExpression": Attr("email").eq(email)}
    while True:
        resp = users_table.scan(**scan_kwargs)
        items = resp.get("Items", [])
        if items:
            return items[0]
        if "LastEvaluatedKey" not in resp:
            return None
        scan_kwargs["ExclusiveStartKey"] = resp["LastEvaluatedKey"]


def handler(event, context):
    method = event["requestContext"]["http"]["method"]
    path = event["rawPath"]

    if method == "POST" and path.endswith("/auth/signup"):
        return signup(event)
    if method == "POST" and path.endswith("/auth/login"):
        return login(event)
    if method == "GET" and path.endswith("/auth/me"):
        return me(event)
    if method == "POST" and path.endswith("/auth/profile"):
        return update_profile(event)
    return reply(404, {"error": "Not found"})


def signup(event):
    body = read_body(event)
    name = clean_text(body.get("name"))
    email = clean_text(body.get("email")).lower()
    phone = clean_text(body.get("phone"))
    password = body.get("password") or ""
    city = clean_text(body.get("city"))
    state = clean_text(body.get("state"))
    role = clean_text(body.get("role")).lower()

    if not name or not email or not phone or not city or not state:
        return reply(400, {"error": "Please fill in all required fields."})
    if not EMAIL_RE.match(email):
        return reply(400, {"error": "Please enter a valid email address."})
    if not PHONE_RE.match(phone):
        return reply(400, {"error": "Please enter a valid contact number."})
    if len(password) < 8 or not any(c.isalpha() for c in password) or not any(c.isdigit() for c in password):
        return reply(400, {"error": "Password must be at least 8 characters and include a letter and a number."})
    if role not in VALID_ROLES:
        return reply(400, {"error": "Role must be donor, volunteer, or shelter."})

    if find_user_by_email(email):
        return reply(409, {"error": "An account with this email already exists."})

    record = {
        "id": str(uuid.uuid4()),
        "name": name,
        "email": email,
        "phone": phone,
        "passwordHash": hash_password(password),
        "city": city,
        "state": state,
        "role": role,
        "createdAt": int(time.time()),
    }

    if role == "donor":
        org_name = clean_text(body.get("orgName"))
        pref_type = clean_text(body.get("preferredType"))
        if org_name:
            record["orgName"] = org_name
        if pref_type:
            record["preferredType"] = pref_type
    elif role == "volunteer":
        availability = clean_text(body.get("availability"))
        pref_area = clean_text(body.get("preferredArea"))
        if not availability:
            return reply(400, {"error": "Volunteers must specify their availability."})
        record["availability"] = availability
        if pref_area:
            record["preferredArea"] = pref_area
    elif role == "shelter":
        shelter_name = clean_text(body.get("shelterName"))
        address = clean_text(body.get("address"))
        if not shelter_name or not address:
            return reply(400, {"error": "Shelters must provide a shelter name and complete address."})
        record["shelterName"] = shelter_name
        record["address"] = address

    users_table.put_item(Item=record)
    token = create_token(record)
    return reply(200, {"token": token, "user": public_user(record)})


def login(event):
    body = read_body(event)
    email = clean_text(body.get("email")).lower()
    password = body.get("password") or ""
    if not email or not password:
        return reply(400, {"error": "Enter your email and password."})

    user = find_user_by_email(email)
    if not user or not verify_password(password, user.get("passwordHash", "")):
        return reply(401, {"error": "Invalid email or password."})

    token = create_token(user)
    return reply(200, {"token": token, "user": public_user(user)})


def me(event):
    claims = verify_token(event)
    if not claims:
        return reply(401, {"error": "Unauthorized"})
    user = users_table.get_item(Key={"id": claims["sub"]}).get("Item")
    if not user:
        return reply(404, {"error": "User not found"})
    return reply(200, {"user": public_user(user)})


def update_profile(event):
    claims = verify_token(event)
    if not claims:
        return reply(401, {"error": "Unauthorized"})
    body = read_body(event)
    user = users_table.get_item(Key={"id": claims["sub"]}).get("Item")
    if not user:
        return reply(404, {"error": "User not found"})

    for field in ("name", "phone", "city", "state", "orgName", "preferredType", "availability", "preferredArea", "shelterName", "address"):
        val = clean_text(body.get(field))
        if val:
            user[field] = val

    users_table.put_item(Item=user)
    return reply(200, {"user": public_user(user)})
