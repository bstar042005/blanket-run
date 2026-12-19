
import os
import uuid

import boto3
from boto3.dynamodb.conditions import Attr
from botocore.exceptions import ClientError

from common import clean_text, read_body, reply, valid_qty

dynamodb = boto3.resource("dynamodb")
table = dynamodb.Table(os.environ["REQUESTS_TABLE"])
bundles_table = dynamodb.Table(os.environ["BUNDLES_TABLE"])


def handler(event, context):
    method = event["requestContext"]["http"]["method"]

    if method == "GET":
        return reply(200, table.scan()["Items"])
    if method == "DELETE":
        return remove(event)

    body = read_body(event)
    shelter = clean_text(body.get("shelter"))
    item = clean_text(body.get("item"))
    qty = body.get("qty")

    if not shelter or not item or not valid_qty(qty):
        return reply(400, {"error": "Send shelter, item and a whole-number qty"})

    request_id = clean_text(body.get("id")) or str(uuid.uuid4())

    # Read the previous request before updating it
    previous = table.get_item(Key={"id": request_id}).get("Item")

    record = {
        "id": request_id,
        "shelter": shelter,
        "item": item,
        "qty": qty,
    }
    for opt in ("shelterId", "urgency", "requiredBy", "location", "city", "state"):
        val = clean_text(body.get(opt))
        if val:
            record[opt] = val
    if isinstance(body.get("lat"), (int, float)) and isinstance(body.get("lng"), (int, float)):
        record["lat"] = str(body["lat"])
        record["lng"] = str(body["lng"])
    if previous and previous.get("createdAt"):
        record["createdAt"] = previous["createdAt"]
    else:
        import time
        record["createdAt"] = int(time.time())

    table.put_item(Item=record)

    # Warn volunteers if the requested quantity was reduced
    if previous and int(qty) < int(previous["qty"]):
        warning = f"Shelter now needs only {qty}."
        warn_oversized_claimed_bundles(request_id, warning, qty)

    elif previous and int(qty) > int(previous["qty"]):
        clear_claimed_bundle_warnings(request_id)

    return reply(200, record)


def warn_oversized_claimed_bundles(request_id, warning, request_qty):
    scan_kwargs = {
        "FilterExpression": (
            Attr("requestId").eq(request_id) &
            Attr("status").eq("claimed")
        )
    }

    while True:
        response = bundles_table.scan(**scan_kwargs)

        for bundle in response.get("Items", []):
            if int(bundle["qty"]) > int(request_qty):
                bundles_table.update_item(
                    Key={"id": bundle["id"]},
                    UpdateExpression="SET requestWarning = :warning",
                    ExpressionAttributeValues={":warning": warning},
                )
            elif "requestWarning" in bundle:
                bundles_table.update_item(
                    Key={"id": bundle["id"]},
                    UpdateExpression="REMOVE requestWarning",
                )

        if "LastEvaluatedKey" not in response:
            break

        scan_kwargs["ExclusiveStartKey"] = response["LastEvaluatedKey"]

def clear_claimed_bundle_warnings(request_id):
    scan_kwargs = {
        "FilterExpression": (
            Attr("requestId").eq(request_id) &
            Attr("status").eq("claimed")
        )
    }

    while True:
        response = bundles_table.scan(**scan_kwargs)

        for bundle in response.get("Items", []):
            bundles_table.update_item(
                Key={"id": bundle["id"]},
                UpdateExpression="REMOVE requestWarning",
            )

        if "LastEvaluatedKey" not in response:
            break

        scan_kwargs["ExclusiveStartKey"] = response["LastEvaluatedKey"]

def warn_claimed_bundles(request_id, warning):
    scan_kwargs = {
        "FilterExpression": (
            Attr("requestId").eq(request_id) &
            Attr("status").eq("claimed")
        )
    }

    while True:
        response = bundles_table.scan(**scan_kwargs)

        for bundle in response.get("Items", []):
            bundles_table.update_item(
                Key={"id": bundle["id"]},
                UpdateExpression="SET requestWarning = :warning",
                ExpressionAttributeValues={":warning": warning},
            )

        if "LastEvaluatedKey" not in response:
            break

        scan_kwargs["ExclusiveStartKey"] = response["LastEvaluatedKey"]

def remove(event):
    request_id = event["pathParameters"]["id"]

    # Confirm the request exists before warning volunteers
    existing = table.get_item(Key={"id": request_id}).get("Item")

    if not existing:
        return reply(404, {"error": "This request is already gone"})

    warning = (
        f"The request from {existing['shelter']} for {existing['item']} "
        "was cancelled. Please check with the shelter before delivery."
    )

    # Warn volunteers before deleting the request
    warn_claimed_bundles(request_id, warning)

    try:
        table.delete_item(
            Key={"id": request_id},
            ConditionExpression="attribute_exists(id)",
        )
    except ClientError as e:
        if e.response["Error"]["Code"] == "ConditionalCheckFailedException":
            return reply(404, {"error": "This request is already gone"})
        raise

    return reply(200, {"deleted": request_id})
