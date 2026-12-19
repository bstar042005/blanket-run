import os
import time
import uuid

import boto3

from common import clean_text, read_body, reply

dynamodb = boto3.resource("dynamodb")
table = dynamodb.Table(os.environ.get("COLLECTION_POINTS_TABLE", "CollectionPointsTable"))


def handler(event, context):
    method = event["requestContext"]["http"]["method"]
    if method == "GET":
        return list_points(event)
    if method == "POST":
        return create_point(event)
    return reply(404, {"error": "Not found"})


def list_points(event):
    params = event.get("queryStringParameters") or {}
    city = clean_text(params.get("city")).lower()

    items = []
    scan_kwargs = {}
    while True:
        resp = table.scan(**scan_kwargs)
        items.extend(resp.get("Items", []))
        if "LastEvaluatedKey" not in resp:
            break
        scan_kwargs["ExclusiveStartKey"] = resp["LastEvaluatedKey"]

    if city:
        items = [p for p in items if clean_text(p.get("city")).lower() == city]

    items.sort(key=lambda p: clean_text(p.get("name")).lower())
    return reply(200, items)


def create_point(event):
    body = read_body(event)
    name = clean_text(body.get("name"))
    address = clean_text(body.get("address"))
    city = clean_text(body.get("city"))
    state = clean_text(body.get("state"))
    landmark = clean_text(body.get("landmark"))
    contact = clean_text(body.get("contact"))

    if not name or not address or not city or not state:
        return reply(400, {"error": "Send name, address, city, and state for the collection point."})

    record = {
        "id": str(uuid.uuid4()),
        "name": name,
        "address": address,
        "city": city,
        "state": state,
        "createdAt": int(time.time()),
    }
    if landmark:
        record["landmark"] = landmark
    if contact:
        record["contact"] = contact
    if isinstance(body.get("lat"), (int, float)) and isinstance(body.get("lng"), (int, float)):
        record["lat"] = str(body["lat"])
        record["lng"] = str(body["lng"])

    table.put_item(Item=record)
    return reply(200, record)
