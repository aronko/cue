#!/bin/zsh
set -eu
cd "${0:a:h}/.."
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
./setup.command
uv pip install --python .venv/bin/python pyinstaller==6.22.3
out=$(mktemp -d)
mkdir -p dist
trap 'rm -rf "$out"' EXIT
app="$out/Cue.app"
mkdir -p "$app/Contents/"{MacOS,Resources}
res="$app/Contents/Resources"
.venv/bin/pyinstaller --log-level WARN --onedir --specpath "$out" --workpath "$out/work" --distpath "$res" \
  --name engine --add-binary "$PWD/.venv/lib/python3.12/site-packages/vosk/libvosk.dyld:vosk" --hidden-import _cffi_backend server.py
mkdir "$res/public"
cp public/{index.html,match.js,cue.js,mic.js,awake.mp4} "$res/public/"
cp -R vosk-model-small-en-us-0.15 "$res/"
cp mac/Info.plist "$app/Contents/"
swiftc -O mac/Cue.swift -o "$app/Contents/MacOS/Cue"
swift mac/Icon.swift "$out/Cue.iconset"
iconutil -c icns "$out/Cue.iconset" -o "$res/Cue.icns"
codesign --force --deep --sign - "$app"
codesign --verify --deep --strict "$app"
if [[ -e dist/Cue.app ]]; then
  mv dist/Cue.app "dist/Cue-previous-$(basename "$out").app"
fi
mv "$app" dist/Cue.app
echo "$PWD/dist/Cue.app"
