import os
import uuid

import boto3
from botocore.exceptions import ClientError

from common import clean_text, read_body, reply, valid_qty

table = boto3.resource("dynamodb").Table(os.environ["REQUESTS_TABLE"])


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

    # Sending an existing id changes that request
    record = {
        "id": clean_text(body.get("id")) or str(uuid.uuid4()),
        "shelter": shelter,
        "item": item,
        "qty": qty,
    }
    table.put_item(Item=record)
    return reply(200, record)


def remove(event):
    request_id = event["pathParameters"]["id"]
    try:
        # Only delete if the request still exists
        table.delete_item(
            Key={"id": request_id},
            ConditionExpression="attribute_exists(id)",
        )
    except ClientError as e:
        if e.response["Error"]["Code"] == "ConditionalCheckFailedException":
            return reply(404, {"error": "This request is already gone"})
        raise
    return reply(200, {"deleted": request_id})