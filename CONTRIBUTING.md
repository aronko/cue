# Contributing to Cue

Start with a small reproducible example using an invented script. Keep recordings, private scripts, pairing links, QR codes and local build outputs out of commits.

## Run locally

Use macOS with uv and the Xcode command line tools. Run `./setup.command` then `.venv/bin/python server.py`. Visit http://127.0.0.1:8769 in Chrome. The standalone build is documented in the [README](README.md).

## Run tests

Install Node.js 22 and run from the root after setup.

```sh
npm ci
npx playwright install chromium
npm test
.venv/bin/python -m unittest discover -s tests
```

`tests/match.test.cjs` checks speech matching without a browser. The other browser tests use isolated profiles on ports 28769 to 28774 and pass sample transcripts to Cue. The display test pairs a second page over loopback port 8770. The Python wireless tests use loopback port 28771. None require live audio or Wi-Fi. The optional screenshot script `node tests/preview.cjs` expects a running engine with `CUE_PORT=28770` and uses a simulated microphone.

For changes affecting the mic or iPad, test a real read, a pause, “Prompter, top”, reading an earlier line again, a previewed edit, cancellation, iPad remote control on and off, and stopping wireless sharing. Include the device and macOS version in your pull request.

## Code map

- `public/match.js` lines up recognized words with the script. It has no page or browser dependencies.
- `public/cue.js` handles commands, edits, display state and the iPad page.
- `public/mic.js` streams PCM samples from an AudioWorklet.
- `public/awake.mp4` is a silent black video that keeps the iPad awake. The command below creates it.
- `server.py` serves the reader and passes microphone audio to Vosk.
- `assets.py` serves the files in `public/` with their security headers.
- `wireless.py` finds the Mac’s LAN addresses and handles the optional display and temporary QR link.
- `mac/` contains the WebKit host, icon generator and local build script.

```sh
ffmpeg -f lavfi -i color=black:s=16x16:r=1:d=10 -f lavfi -i anullsrc=r=8000:cl=mono -t 10 \
  -c:v libx264 -pix_fmt yuv420p -c:a aac -b:a 8k -map_metadata -1 -movflags +faststart public/awake.mp4
```
