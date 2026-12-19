import os
import time
import uuid

import boto3
from botocore.exceptions import ClientError

from common import clean_text, read_body, reply, valid_qty

table = boto3.resource("dynamodb").Table(os.environ["BUNDLES_TABLE"])


def handler(event, context):
    method = event["requestContext"]["http"]["method"]
    path = event["rawPath"]

    if method == "GET":
        return reply(200, table.scan()["Items"])
    if path.endswith("/claim"):
        return claim(event)
    if path.endswith("/pickup"):
        return pickup(event)
    if path.endswith("/deliver"):
        return deliver(event)
    return add(event)


def add(event):
    body = read_body(event)
    point = clean_text(body.get("point"))
    item = clean_text(body.get("item"))
    qty = body.get("qty")
    if not point or not item or not valid_qty(qty):
        return reply(400, {"error": "Send point, item and a whole-number qty"})

    record = {
        "id": str(uuid.uuid4()),
        "point": point,
        "item": item,
        "qty": qty,
        "availableQty": qty,
        "status": "available",
        "createdAt": int(time.time()),
    }
    for opt in ("donorId", "donorName", "collectionPointId", "city", "state", "address", "landmark", "description", "pickupDate"):
        val = clean_text(body.get(opt))
        if val:
            record[opt] = val
    if isinstance(body.get("lat"), (int, float)) and isinstance(body.get("lng"), (int, float)):
        record["lat"] = str(body["lat"])
        record["lng"] = str(body["lng"])

    table.put_item(Item=record)
    return reply(200, record)


def claim(event):
    body = read_body(event)
    name = clean_text(body.get("name"))
    if not name:
        return reply(400, {"error": "Send your name"})

    # claimedAt (epoch seconds) lets the scheduled Lambda find stale claims
    update = "SET #s = :new, claimedBy = :name, claimedAt = :now"
    values = {
        ":new": "claimed",
        ":old": "available",
        ":name": name,
        ":now": int(time.time()),
    }

    # Optional: which shelter request this claim is for
    request_id = clean_text(body.get("requestId"))
    if request_id:
        update += ", requestId = :rid, forShelter = :shelter"
        values[":rid"] = request_id
        values[":shelter"] = clean_text(body.get("shelter"))

    volunteer_id = clean_text(body.get("volunteerId"))
    if volunteer_id:
        update += ", volunteerId = :vid"
        values[":vid"] = volunteer_id

    return change(
        event,
        update=update,
        condition="#s = :old",
        values=values,
        error="Sorry, this bundle is not available",
    )


def pickup(event):
    name = clean_text(read_body(event).get("name"))
    if not name:
        return reply(400, {"error": "Send your name"})
    return change(
        event,
        update="SET #s = :new, pickedUpAt = :now",
        condition="#s = :old AND claimedBy = :name",
        values={":new": "picked_up", ":old": "claimed", ":name": name, ":now": int(time.time())},
        error="Only the volunteer who claimed it can mark it picked up",
    )


def deliver(event):
    name = clean_text(read_body(event).get("name"))
    if not name:
        return reply(400, {"error": "Send your name"})
    return change(
        event,
        update="SET #s = :new, deliveredAt = :now",
        condition="(#s = :claimed OR #s = :picked) AND claimedBy = :name",
        values={":new": "delivered", ":claimed": "claimed", ":picked": "picked_up", ":name": name, ":now": int(time.time())},
        error="Only the volunteer who claimed it can mark it delivered",
    )


def change(event, update, condition, values, error):
    try:
        # DynamoDB checks the condition and updates in one step,
        # so two volunteers can never both claim a bundle
        result = table.update_item(
            Key={"id": event["pathParameters"]["id"]},
            UpdateExpression=update,
            ConditionExpression=condition,
            ExpressionAttributeNames={"#s": "status"},
            ExpressionAttributeValues=values,
            ReturnValues="ALL_NEW",
        )
    except ClientError as e:
        if e.response["Error"]["Code"] == "ConditionalCheckFailedException":
            return reply(409, {"error": error})
        raise
    return reply(200, result["Attributes"])