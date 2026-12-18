"""EventBridge scheduled handler that expires stale unpicked hot food batches."""

import time
from src.lib.db import BUNDLES_TABLE, _from_ddb, get_clients


def lambda_handler(_event, _context):
    ddb_res, _ = get_clients()
    tbl = ddb_res.Table(BUNDLES_TABLE)
    now = int(time.time())
    expired = 0
    for raw in tbl.scan().get("Items", []):
        item = _from_ddb(raw)
        if item["status"] == "OPEN" and int(item.get("best_before_epoch", now + 1)) < now:
            tbl.update_item(
                Key={"bundle_id": item["bundle_id"]},
                UpdateExpression="SET #st = :exp",
                ExpressionAttributeNames={"#st": "status"},
                ExpressionAttributeValues={":exp": "EXPIRED"},
            )
            expired += 1
    return {"expired_bundles": expired}
