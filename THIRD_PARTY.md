# Third-party components

Cue downloads dependencies separately. Their original licenses apply to those components.

| Component | Purpose |
| --- | --- |
| [Vosk](https://github.com/alphacep/vosk-api) and [vosk-model-small-en-us-0.15](https://alphacephei.com/vosk/models) | Offline English recognition |
| [websockets](https://github.com/python-websockets/websockets) | Reader and display connections |
| [Segno](https://github.com/heuer/segno) | Pairing QR codes |
| [Python](https://www.python.org/) and [PyInstaller](https://pyinstaller.org/) | Local engine and packaging |
| [Playwright](https://playwright.dev/) | Development tests only |

The Mac build bundles Python, the speech model, runtime dependencies and native libraries. Before distributing a binary, review their applicable licenses and include the required notices. The source repository does not ship a prebuilt app.
