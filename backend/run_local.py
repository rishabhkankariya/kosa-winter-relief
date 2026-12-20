"""One-command local server: runs Moto in-process AWS mock + Kosa FastAPI on port 8000."""

import os
import uvicorn
from moto import mock_aws

if __name__ == "__main__":
    os.environ["AWS_ACCESS_KEY_ID"] = "test"
    os.environ["AWS_SECRET_ACCESS_KEY"] = "test"
    os.environ["AWS_REGION"] = "ap-south-1"
    os.environ["KOSA_LOCAL_BOOTSTRAP"] = "1"
    os.environ["KOSA_PERSIST_SQLITE"] = "1"
    os.environ["KOSA_LOCAL_EMAIL_SANDBOX"] = "1"
    with mock_aws():
        uvicorn.run("src.handlers.api:app", host="127.0.0.1", port=8000, log_level="info")
