#!/bin/zsh
cd "${0:a:h}"
url=http://127.0.0.1:8769
ready() { curl -fs "$url" | grep -q 'Cue • Voice prompter' }
if ready; then
  open -a 'Google Chrome' "$url"
  exit
fi
if [[ ! -x .venv/bin/python || ! -f vosk-model-small-en-us-0.15/am/final.mdl ]] || ! .venv/bin/python -c "import segno" 2>/dev/null; then
  ./setup.command || exit 1
fi
.venv/bin/python server.py &
pid=$!
trap 'kill $pid 2>/dev/null' EXIT
for i in {1..50}; do
  if ready; then
    open -a 'Google Chrome' "$url"
    echo "Leave this window open while recording. Press Control-C to quit Cue."
    wait $pid
    exit
  fi
  sleep .2
done
echo "Couldn't start Cue."
