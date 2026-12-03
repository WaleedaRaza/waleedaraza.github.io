#!/bin/bash
# Run the checks for the old board (blawg/board/) and the map page (blawg/#map): bash tests/app/run.sh [shotdir]
set -e
cd "$(dirname "$0")/../.."
SHOWN=$(python3 -c "import json; g={x['id'] for x in json.load(open('blawg/data/groups.json')) if not x.get('hidden')}; print(sum(1 for p in json.load(open('blawg/data/pieces.json')) if p['state']=='live' and p['group'] in g))")
if [ "$SHOWN" -lt 41 ]; then echo "skipped: these checks press the 41st piece on the map and only $SHOWN pieces are shown"; exit 0; fi
PORT=${PORT:-8770}
python3 -m http.server $PORT --bind 127.0.0.1 >/dev/null 2>&1 & SRV=$!
trap 'kill $SRV' EXIT
sleep 1
node tests/app/board.js "http://127.0.0.1:$PORT/blawg/board/" "${1:-}"
node tests/app/layout.js "http://127.0.0.1:$PORT/blawg/board/" "${1:-}"
OUT="${1:-}" node tests/app/mappage.js "http://127.0.0.1:$PORT/blawg/"
