#!/bin/bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
exec "$ROOT/macos/Oversight.app/Contents/MacOS/Oversight"
