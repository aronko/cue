#!/bin/zsh
set -eu
cd "${0:a:h}"
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v uv >/dev/null; then
  echo 'Install uv first (brew install uv), then reopen Cue.'
  exit 1
fi
uv venv --allow-existing --python 3.12 .venv
uv pip install --python .venv/bin/python -r requirements.txt
model=vosk-model-small-en-us-0.15
if [[ ! -f "$model/am/final.mdl" ]]; then
  tmp=$(mktemp -d .cue-setup.XXXXXXXX)
  trap 'rm -rf "$tmp"' EXIT
  curl -fL --retry 2 "https://alphacephei.com/vosk/models/$model.zip" -o "$tmp/model.zip"
  echo "30f26242c4eb449f948e42cb302dd7a686cb29a3423a8367f99ff41780942498  $tmp/model.zip" | shasum -a 256 -c -
  unzip -q "$tmp/model.zip" -d "$tmp"
  if [[ -e "$model" ]]; then
    echo "Incomplete model directory. Move $model aside and rerun setup."
    exit 1
  fi
  mv "$tmp/$model" "$model"
fi
