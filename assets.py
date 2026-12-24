"""Serve the few files in public/ with strict headers."""
from pathlib import Path

from websockets.datastructures import Headers

TYPES = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mp4': 'video/mp4'}


def serve_file(conn, name, policy):
    path = Path('public') / name
    response = conn.respond(200, '')
    response.body = path.read_bytes()
    response.headers = Headers({
        'Date': response.headers['Date'],
        'Connection': 'close',
        'Content-Length': str(len(response.body)),
        'Content-Type': TYPES[path.suffix],
        'Cache-Control': 'no-store',
        'Referrer-Policy': 'no-referrer',
        'Content-Security-Policy': f"default-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'; {policy}",
    })
    return response
