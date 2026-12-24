import os
import asyncio, json
from websockets.asyncio.server import serve
import vosk
from assets import serve_file
from wireless import share

PORT = int(os.environ.get("CUE_PORT", "8769"))
origin = f'http://127.0.0.1:{PORT}'
vosk.SetLogLevel(-1)
model = vosk.Model('vosk-model-small-en-us-0.15')
files = {'/': 'index.html', '/match.js': 'match.js', '/cue.js': 'cue.js', '/mic.js': 'mic.js'}

def route(conn, req):
    if req.headers.get('Host') != origin[7:]:
        return conn.respond(403, 'Local only')
    if req.path in ('/voice','/cast') and req.headers.get('Origin') == origin:
        return None
    if req.path not in files:
        return conn.respond(404, 'Missing')
    return serve_file(conn, files[req.path], f"img-src 'self' data:; connect-src ws://127.0.0.1:{PORT}")

async def listen(ws):
    if ws.request.path == '/cast':
        return await share(ws)
    rec = vosk.KaldiRecognizer(model, 16000)
    last = ''
    async for data in ws:
        if not isinstance(data, bytes):
            return
        final = rec.AcceptWaveform(data)
        words = json.loads(rec.Result() if final else rec.PartialResult())['text' if final else 'partial']
        if final or words != last:
            await ws.send(json.dumps([words, bool(final)]))
        last = '' if final else words

async def main():
    async with serve(listen, '127.0.0.1', PORT, process_request=route, origins=[origin], compression=None):
        print('Cue is ready at', origin, flush=True)
        await asyncio.Future()

if __name__ == '__main__':
    asyncio.run(main())
