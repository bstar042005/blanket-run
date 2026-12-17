import os
import uuid

import boto3

from common import clean_text, read_body, reply, valid_qty

table = boto3.resource("dynamodb").Table(os.environ["REQUESTS_TABLE"])


def handler(event, context):
    if event["requestContext"]["http"]["method"] == "GET":
        return reply(200, table.scan()["Items"])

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
