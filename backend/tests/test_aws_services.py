"""Tests for DynamoDB Streams -> SNS rerouting, EventBridge expiry sweep, and S3+Polly audio."""

from __future__ import annotations

import os
import sys
import time
from unittest.mock import MagicMock, patch

import boto3
from moto import mock_aws

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from src.handlers.audio import MEDIA_BUCKET, get_or_create_hindi_audio  # noqa: E402
from src.handlers.expiry import lambda_handler as expiry_handler  # noqa: E402
from src.handlers.reroute import lambda_handler as reroute_handler  # noqa: E402
from src.lib.db import (  # noqa: E402
    BUNDLES_TABLE,
    _to_ddb,
    claim_bundle_atomic,
    ensure_tables,
    get_clients,
    seed_sample_data,
)


@mock_aws
def test_dynamodb_stream_triggers_sns_reroute():
    ddb_res, ddb_cli = get_clients()
    ensure_tables(ddb_cli)
    seed_sample_data(ddb_res)

    sns = boto3.client("sns", region_name="ap-south-1")
    topic_arn = sns.create_topic(Name="Kosa_MidRouteAlerts")["TopicArn"]

    # Create an active IN_TRANSIT claim targeting sh-mori-gate
    st, _ = claim_bundle_atomic(
        ddb_res,
        ddb_cli,
        bundle_id="bd-blankets-gate4",
        volunteer_id="vol-1",
        volunteer_name="Rohan",
        qty=25,
        target_shelter_id="sh-mori-gate",
    )
    assert st == 200

    stream_event = {
        "Records": [
            {
                "eventName": "MODIFY",
                "dynamodb": {
                    "NewImage": {
                        "shelter_id": {"S": "sh-mori-gate"},
                        "blankets_needed": {"N": "0"},
                        "meals_needed": {"N": "40"},
                    }
                },
            }
        ]
    }
    with patch("src.handlers.reroute.ALERTS_TOPIC_ARN", topic_arn):
        res = reroute_handler(stream_event, None)
    assert res["notified"] == 1


@mock_aws
def test_eventbridge_expiry_marks_stale_food_expired():
    ddb_res, ddb_cli = get_clients()
    ensure_tables(ddb_cli)
    now = int(time.time())
    ddb_res.Table(BUNDLES_TABLE).put_item(
        Item=_to_ddb(
            {
                "bundle_id": "bd-stale-food",
                "type": "FOOD",
                "title": "Stale Meals",
                "donor_name": "Kitchen",
                "pickup_landmark": "Gate 1",
                "eloc": "ABC123",
                "lat": 28.66,
                "lng": 77.22,
                "total_qty": 10,
                "available_qty": 10,
                "best_before_epoch": now - 120,
                "ttl_epoch": now + 3600,
                "target_shelter_id": "sh-mori-gate",
                "status": "OPEN",
                "version": 1,
            }
        )
    )
    out = expiry_handler({}, None)
    assert out["expired_bundles"] == 1
    updated = ddb_res.Table(BUNDLES_TABLE).get_item(Key={"bundle_id": "bd-stale-food"})["Item"]
    assert updated["status"] == "EXPIRED"


@mock_aws
def test_polly_audio_synthesizes_and_caches_in_s3():
    s3 = boto3.client("s3", region_name="ap-south-1")
    s3.create_bucket(
        Bucket=MEDIA_BUCKET,
        CreateBucketConfiguration={"LocationConstraint": "ap-south-1"},
    )
    fake_stream = MagicMock()
    fake_stream.read.return_value = b"ID3-fake-mp3-bytes"

    with patch("src.handlers.audio.boto3.client") as mock_client:
        polly_mock = MagicMock()
        polly_mock.synthesize_speech.return_value = {"AudioStream": fake_stream}

        def client_factory(service, **_kwargs):
            return s3 if service == "s3" else polly_mock

        mock_client.side_effect = client_factory
        out = get_or_create_hindi_audio("sh-mori-gate", "Mori Gate paas hai")
        assert out["s3_key"] == "audio/sh-mori-gate-hi.mp3"
        assert "audio/sh-mori-gate-hi.mp3" in out["audio_url"]
        polly_mock.synthesize_speech.assert_called_once()
