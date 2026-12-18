"""Amazon Polly (hi-IN) + S3 cached audio synthesis for shelter directions."""

from __future__ import annotations

import os
import boto3
from botocore.exceptions import ClientError

MEDIA_BUCKET = os.getenv("MEDIA_BUCKET", "kosa-media-local")


def get_or_create_hindi_audio(shelter_id: str, text: str) -> dict[str, str]:
    """Synthesize Hindi shelter directions via Amazon Polly and cache in S3."""
    region = os.getenv("AWS_REGION", "ap-south-1")
    endpoint = os.getenv("AWS_ENDPOINT_URL") or None
    s3 = boto3.client("s3", region_name=region, endpoint_url=endpoint)
    polly = boto3.client("polly", region_name=region, endpoint_url=endpoint)
    key = f"audio/{shelter_id}-hi.mp3"

    try:
        s3.head_object(Bucket=MEDIA_BUCKET, Key=key)
    except ClientError:
        resp = polly.synthesize_speech(
            Text=text,
            OutputFormat="mp3",
            VoiceId="Aditi",
            LanguageCode="hi-IN",
        )
        audio_bytes = resp["AudioStream"].read()
        s3.put_object(
            Bucket=MEDIA_BUCKET,
            Key=key,
            Body=audio_bytes,
            ContentType="audio/mpeg",
        )

    url = s3.generate_presigned_url(
        "get_object",
        Params={"Bucket": MEDIA_BUCKET, "Key": key},
        ExpiresIn=3600,
    )
    return {"s3_key": key, "audio_url": url}
