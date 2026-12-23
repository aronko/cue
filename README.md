# Cue

A voice-following teleprompter for Mac. Read at your own pace, pause between takes, or say **“Prompter, top”** to start over. Use the Mac screen or pair an iPad over Wi-Fi.

English speech recognition runs locally with [Vosk](https://alphacephei.com/vosk/). No account, API key, or cloud transcription. Once installed, the reader works offline.

![Cue following a sample script with the current word highlighted in mint](docs/reader.png)

## Build the Mac app

Tested on Apple silicon. Install the Xcode Command Line Tools (`xcode-select --install`) and [uv](https://docs.astral.sh/uv/) (`brew install uv`). Open Terminal and run

```sh
git clone https://github.com/aronko/cue.git
cd cue
./mac/build.command
open dist/Cue.app
```

The first build downloads Python 3.12 if needed, dependencies and a checksum-verified 40 MB English model. You can move **dist/Cue.app** to Applications. This local build is ad-hoc signed. Rebuild after updating the source.

1. Choose **Script**, paste the text and select **Use script**. Leave blank lines between paragraphs.
2. Select **Start listening**, allow microphone access and read the white line. The highlighted word follows your voice. If you skip a large section, click any word to reposition.
3. For a second screen, choose **iPad** and scan the QR code in Safari on the same trusted Wi-Fi network. See [wireless display](#wireless-display-without-sidecar) for privacy and setup.
4. Use **Mirror** or **Flip vertical** to match your teleprompter glass. Press **Escape** to restore hidden controls.

Quit with Command-Q to stop the speech engine.

## Run in Chrome instead

1. Install Chrome and [uv](https://docs.astral.sh/uv/) on the Mac. With Homebrew, run `brew install uv`.
2. Double-click **Open Cue.command** in Finder. The first launch downloads Python 3.12 if needed, Python dependencies and a 40 MB English Vosk model. Run **setup.command** to repair the installation.
3. Keep Terminal open. In Chrome, choose **Script**, paste your text and choose **Use script**. Blank lines separate paragraphs. With no blank lines, each new line starts a paragraph.
4. Click **Start listening**, allow microphone access and read the white line. The footer shows mic levels and recent recognized words.
5. For Sidecar, mirror the Mac screen or extend it and move Chrome onto the iPad. Use the Mac keyboard or pointer. **Mirror** flips left to right. **Flip vertical** (V) flips top to bottom, even with controls hidden. Enable both for a 180° rotation. Cue remembers both settings in this browser.

Use Space to toggle the mic, arrow keys to move one line and Escape to bring back hidden controls. Click a word to reposition. Stop the server with Control-C in Terminal.

## Voice commands

Start each command with “Prompter” and pause afterward.

- “Prompter, scroll to the top.”
- “Prompter, back one paragraph.”
- “Prompter, go down three lines.”
- “Prompter, pause.” The mic stays on for “Prompter, resume.”
- “Prompter, let's remove this part.” Cue previews the current sentence.
- “Prompter, replace this sentence with today we're trying something new.”

Say “Prompter, confirm” or “Prompter, cancel” after reviewing the preview. “Prompter, undo” restores up to 20 voice edits, one at a time. Reloading or saving from Script clears undo history.

## Local data

After setup, Cue works offline without credentials. The reader sends audio to Vosk over loopback on this Mac (port 18769 in the app, 8769 in Chrome). Cue does not record audio to disk. The current script and font size persist in this browser profile. Use Script → Clear → Use script to restore the example. The local environment and model are excluded from Git.

## Sidecar controls

Keep the reading window on the iPad. Click **Remote** and move that window to the Mac once, or open http://127.0.0.1:8769/#remote in a separate window in the same browser profile. Check for **Connected**. The remote sends to all updated Cue readers in that profile. Keep one reader open. The standalone app and Chrome use separate storage.

Paste into the remote and press Command-Enter. The reader jumps to the top, keeps its microphone setting and clears voice-edit undo history. The remote only sends on request. **Load current script** replaces the draft with the reader's latest text. Enable the microphone on the reader itself.

With the reading window focused, press S, Command-V, Command-Enter to replace the script without using a mouse. Escape cancels. A mint ring follows the pointer over the reading page and disappears when idle.

## Wireless display without Sidecar

On a trusted private Wi-Fi network, open Cue on the Mac, choose **iPad** and scan the QR code with the iPad camera. Open it in Safari and leave that page visible. Start listening on the Mac. The iPad follows word position, text size, mirror settings and edit previews. A second viewer replaces the first. Click **iPad → Stop sharing** when done.

The Mac keeps its display awake during sharing. iPad Auto-Lock can still interrupt Safari. This requires direct device-to-device connectivity on the Wi-Fi network and an inbound connection to the Mac on TCP 8770. Audio and controls remain on loopback. The script travels in cleartext on the LAN to the viewer with the private link. Closing or refreshing the Mac reader ends sharing and invalidates the link. The viewer retries transient disconnects.

## Troubleshooting

- **No microphone signal** — Check the input device in System Settings → Sound and allow Cue or Chrome under Privacy & Security → Microphone.
- **iPad cannot connect** — Use a trusted network that allows direct connections. The current build checks the Mac’s en0 interface for a private IPv4 address. If that interface is unavailable, use Sidecar.
- **Busy port** — Quit the other copy of Cue. Only one window can share a display at a time.
- **Install interrupted** — Rerun `./setup.command`. If setup reports an incomplete model, move that model folder aside first.

## Development

See [Contributing](CONTRIBUTING.md) for tests and [Security](SECURITY.md) for the local data flow and reporting guidance. The source tree excludes the speech model, Python environment and built app. See [third-party components](THIRD_PARTY.md).

## License

Cue’s source code is available under the [MIT License](LICENSE). See [third-party components](THIRD_PARTY.md) for the speech model and dependencies.
