"""DynamoDB Streams handler that publishes SNS mid-route alerts when shelter needs drop to 0."""

import json
import os
import boto3
from src.lib.db import CLAIMS_TABLE, _from_ddb, get_clients

ALERTS_TOPIC_ARN = os.getenv("ALERTS_TOPIC_ARN", "")


def lambda_handler(event, _context):
    ddb_res, _ = get_clients()
    sns = boto3.client("sns", region_name=os.getenv("AWS_REGION", "ap-south-1"))
    notified = 0

    for record in event.get("Records", []):
        if record.get("eventName") != "MODIFY":
            continue
        new_img = record["dynamodb"].get("NewImage", {})
        shelter_id = new_img.get("shelter_id", {}).get("S")
        blankets_needed = int(new_img.get("blankets_needed", {}).get("N", "1"))
        meals_needed = int(new_img.get("meals_needed", {}).get("N", "1"))
        if not shelter_id or (blankets_needed > 0 and meals_needed > 0):
            continue

        claims = [
            _from_ddb(c)
            for c in ddb_res.Table(CLAIMS_TABLE).scan().get("Items", [])
            if c.get("target_shelter_id") == shelter_id and c.get("status") == "IN_TRANSIT"
        ]
        for claim in claims:
            if ALERTS_TOPIC_ARN:
                sns.publish(
                    TopicArn=ALERTS_TOPIC_ARN,
                    Subject="Kosa Mid-Route Shelter Update",
                    Message=json.dumps(
                        {
                            "claim_id": claim["claim_id"],
                            "volunteer": claim["volunteer_name"],
                            "shelter_id": shelter_id,
                            "action": "REROUTE_REQUIRED",
                        }
                    ),
                )
            notified += 1

    return {"notified": notified}
