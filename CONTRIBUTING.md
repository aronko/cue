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

Browser tests use an isolated profile on port 28769 and pass sample transcripts to Cue. Wireless tests use loopback port 28771. Neither requires live audio. The optional screenshot script `node tests/preview.cjs` expects a running engine with `CUE_PORT=28770` and uses a simulated microphone.

For changes affecting the mic or iPad, test a real read, a pause, “Prompter, top”, a previewed edit, cancellation, and stopping wireless sharing. Include the device and macOS version in your pull request.

## Code map

- `public/cue.js` handles speech matching, commands, edits and display state.
- `public/mic.js` streams PCM samples from an AudioWorklet.
- `server.py` serves the reader and passes microphone audio to Vosk.
- `wireless.py` handles the optional display and temporary QR link.
- `mac/` contains the WebKit host, icon generator and local build script.
