"""One temporary, read-only iPad display per sharing session."""
import asyncio
import ipaddress
import json
import os
import secrets
import subprocess
from pathlib import Path

import segno
from websockets.asyncio.server import serve
from websockets.exceptions import ConnectionClosed


DISPLAY_PORT = 8770


def private_address():
    try:
        ip = subprocess.check_output(['/usr/sbin/ipconfig','getifaddr','en0'],text=True).strip()
        if not any(ipaddress.ip_address(ip) in ipaddress.ip_network(net)
                   for net in ('10.0.0.0/8','172.16.0.0/12','192.168.0.0/16')):
            raise ValueError
        return ip
    except (ValueError, OSError, subprocess.CalledProcessError):
        return None


async def share(host):
    ip = private_address()
    if not ip:
        await host.send(json.dumps({'error':'Connect the Mac to a private Wi-Fi network.'}))
        return
    address = f'{ip}:{DISPLAY_PORT}'
    key = secrets.token_urlsafe(24)
    url = f'http://{address}/#{key}'
    latest = None
    viewer = None

    def route(conn, req):
        if req.headers.get('Host') != address:
            return conn.respond(403, 'Invalid host')
        if req.path == '/watch' and req.headers.get('Origin') == 'http://' + address:
            return None
        if req.path not in ('/', '/match.js', '/cue.js'):
            return conn.respond(404, 'Missing')
        name = 'index.html' if req.path == '/' else req.path[1:]
        response = conn.respond(200, (Path('public') / name).read_text())
        del response.headers['Content-Type']
        response.headers['Content-Type'] = 'text/html; charset=utf-8' if req.path=='/' else 'text/javascript'
        response.headers['Cache-Control'] = 'no-store'
        response.headers['Referrer-Policy'] = 'no-referrer'
        response.headers['Content-Security-Policy'] = f"default-src 'self'; style-src 'unsafe-inline'; connect-src ws://{address}; frame-ancestors 'none'"
        return response

    async def watch(ws):
        nonlocal viewer
        try:
            supplied = await asyncio.wait_for(ws.recv(), 5)
            if supplied != key:
                await ws.close(1008)
                return
            old, viewer = viewer, ws
            if old:
                await old.close(4001, 'Another display connected')
            if latest:
                await ws.send(latest)
            await host.send('{"connected":true}')
            await ws.wait_closed()
        except (TimeoutError, ConnectionClosed):
            pass
        finally:
            if viewer is ws:
                viewer = None
                try:
                    await host.send('{"connected":false}')
                except ConnectionClosed:
                    pass

    try:
        server = await serve(watch, ip, DISPLAY_PORT, process_request=route, origins=['http://'+address],
                             max_size=128, close_timeout=1, ping_interval=5, ping_timeout=8)
    except OSError:
        await host.send(json.dumps({'error':'Another Cue window may already be sharing.'}))
        return
    async with server:
        await host.send(json.dumps({'url':url,'qr':segno.make(url).png_data_uri(scale=8)}))
        awake = await asyncio.create_subprocess_exec('/usr/bin/caffeinate','-d','-w',str(os.getpid()))
        try:
            async for state in host:
                if not isinstance(state,str):
                    break
                latest = state
                if viewer:
                    try:
                        await viewer.send(state)
                    except ConnectionClosed:
                        pass
        finally:
            if awake.returncode is None:
                awake.terminate()
                await awake.wait()
