"""Build a minimal Linux ARM64 AWS Lambda deployment bundle + CloudFormation template."""

from __future__ import annotations

import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
BUILD_DIR = ROOT / ".aws-build"
LAMBDA_DIR = BUILD_DIR / "lambda"
REQ_FILE = ROOT / "requirements-prod.txt"
TEMPLATE_SRC = ROOT / "template.yaml"
TEMPLATE_OUT = BUILD_DIR / "template.yaml"


def main() -> None:
    if BUILD_DIR.exists():
        shutil.rmtree(BUILD_DIR)
    LAMBDA_DIR.mkdir(parents=True, exist_ok=True)

    pip_cmd = [
        sys.executable,
        "-m",
        "pip",
        "install",
        "--upgrade",
        "--target",
        str(LAMBDA_DIR),
        "--platform",
        "manylinux2014_aarch64",
        "--implementation",
        "cp",
        "--python-version",
        "3.11",
        "--only-binary=:all:",
        "-r",
        str(REQ_FILE),
    ]
    subprocess.run(pip_cmd, check=True)

    shutil.copytree(
        ROOT / "src",
        LAMBDA_DIR / "src",
        ignore=shutil.ignore_patterns("__pycache__", "*.pyc", "requirements.txt"),
    )

    # Strip unneeded dist-info bloat to keep Lambda zip lightweight and cold starts fast
    for info_dir in LAMBDA_DIR.glob("*.dist-info"):
        shutil.rmtree(info_dir, ignore_errors=True)
    for cache_dir in LAMBDA_DIR.rglob("__pycache__"):
        shutil.rmtree(cache_dir, ignore_errors=True)

    # Emit build-scoped template pointing CodeUri directly at ./lambda
    tpl_text = TEMPLATE_SRC.read_text(encoding="utf-8")
    tpl_text = tpl_text.replace("CodeUri: .", "CodeUri: ./lambda")
    TEMPLATE_OUT.write_text(tpl_text, encoding="utf-8")

    total_mb = sum(p.stat().st_size for p in LAMBDA_DIR.rglob("*") if p.is_file()) / (1024 * 1024)
    print(f"Built AWS Lambda ARM64 bundle at {LAMBDA_DIR} ({total_mb:.2f} MB uncompressed)")
    print(f"Generated packaged input template at {TEMPLATE_OUT}")


if __name__ == "__main__":
    main()
