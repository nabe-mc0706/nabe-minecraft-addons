#!/usr/bin/env python3
"""新しい UUID を作るだけのスクリプト。manifest.json の uuid を差し替えるときに使う

    python3 scripts/new_uuid.py      # 1個
    python3 scripts/new_uuid.py 4    # 4個
"""
import sys
import uuid

n = int(sys.argv[1]) if len(sys.argv) > 1 else 1
for _ in range(n):
    print(uuid.uuid4())
