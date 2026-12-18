import os, time, boto3
from boto3.dynamodb.conditions import Attr
from botocore.exceptions import ClientError

table = boto3.resource("dynamodb").Table(os.environ["BUNDLES_TABLE"])
LIMIT = int(os.environ["CLAIM_LIMIT_SECONDS"])

def handler(event, context):
    cutoff = int(time.time()) - LIMIT
    kwargs = {"FilterExpression": Attr("status").eq("claimed") & Attr("claimedAt").lt(cutoff)}
    released = 0
    while True:
        resp = table.scan(**kwargs)
        for item in resp["Items"]:
            try:
                table.update_item(
                    Key={"id": item["id"]},  # use your real key name
                    UpdateExpression="SET #s = :available, releasedAt = :now REMOVE claimedBy, claimedAt",
                    ConditionExpression="#s = :claimed AND claimedAt < :cutoff",
                    ExpressionAttributeNames={"#s": "status"},
                    ExpressionAttributeValues={
                        ":available": "available",
                        ":claimed": "claimed",
                        ":cutoff": cutoff,
                        ":now": int(time.time()),
                    },
                )
                released += 1
            except ClientError as e:
                if e.response["Error"]["Code"] != "ConditionalCheckFailedException":
                    raise  # delivered a second ago -> skip silently
        if "LastEvaluatedKey" not in resp:
            break
        kwargs["ExclusiveStartKey"] = resp["LastEvaluatedKey"]
    return {"released": released}
