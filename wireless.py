"""One temporary iPad display per sharing session. View only unless the reader allows control."""
import asyncio
import ipaddress
import json
import os
import re
import secrets
import subprocess

import segno
from websockets.asyncio.server import serve
from websockets.exceptions import ConnectionClosed

from assets import serve_file


DISPLAY_PORT = 8770
HEARTBEAT = 3
STOPPED = 4000
REPLACED = 4001
ACTIONS = {'restart', 'back', 'up', 'down', 'toggle'}
FILES = {'/': 'index.html', '/match.js': 'match.js', '/cue.js': 'cue.js', '/awake.mp4': 'awake.mp4'}
PRIVATE = [ipaddress.ip_network(net) for net in ('10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16')]
# Wi-Fi, Ethernet and Thunderbolt adapters are en*. Leave out VPN tunnels, AirDrop and the like.
LAN = re.compile(r'(en|bond|vlan|bridge)\d+')


def run(*command):
    try:
        return subprocess.run(command, capture_output=True, text=True, timeout=3).stdout
    except (OSError, subprocess.TimeoutExpired):
        return ''


def private_addresses():
    """List this Mac's private IPv4 addresses, starting with the one most likely to reach an iPad."""
    default = re.search(r'interface: (\S+)', run('/sbin/route', '-n', 'get', 'default'))
    found = []
    for block in re.split(r'\n(?=\S)', run('/sbin/ifconfig')):
        name = block.partition(':')[0]
        if not LAN.fullmatch(name) or 'status: inactive' in block:
            continue
        for ip in re.findall(r'^\s+inet (\S+)', block, re.M):
            if any(ipaddress.ip_address(ip) in net for net in PRIVATE):
                # Bridges are usually virtual machines or Internet Sharing, so try them last.
                order = (not default or name != default[1], name.startswith('bridge'), int(re.search(r'\d+', name)[0]))
                found.append((order, ip))
    return [ip for _, ip in sorted(found)]


def local_name():
    name = run('/usr/sbin/scutil', '--get', 'LocalHostName').strip()
    return f'{name}.local' if re.fullmatch(r'[A-Za-z0-9-]+', name) else None


async def share(host):
    try:
        resume = json.loads(await host.recv()).get('resume')
    except ConnectionClosed:
        return
    ips = private_addresses()
    if not ips:
        await host.send(json.dumps({'error':'Connect the Mac to a private Wi-Fi or Ethernet network.'}))
        return
    names = [ips[0], *filter(None, [local_name()]), *ips[1:]]
    addresses = [f'{name}:{DISPLAY_PORT}' for name in names]
    # The reader may reuse its own key after the server restarts, so the iPad's link keeps working.
    key = resume if re.fullmatch(r'[\w-]{32}', resume or '') else secrets.token_urlsafe(24)
    url, *others = [f'http://{address}/#{key}' for address in addresses]
    origins = {'http://' + address.lower() for address in addresses}
    latest = None
    control = False
    viewer = None

    def route(conn, req):
        address = req.headers.get('Host', '').lower()
        if 'http://' + address not in origins:
            return conn.respond(403, 'Invalid host')
        if req.path == '/watch' and req.headers.get('Origin') == 'http://' + address:
            return None
        if req.path not in FILES:
            return conn.respond(404, 'Missing')
        return serve_file(conn, FILES[req.path], f"connect-src 'self' ws://{address}; media-src blob:")

    async def beat(ws):
        # The display cannot see WebSocket pings, so give it something to notice a silent drop by.
        while True:
            await asyncio.sleep(HEARTBEAT)
            await ws.send('{}')

    async def watch(ws):
        nonlocal viewer
        pulse = None
        try:
            supplied = await asyncio.wait_for(ws.recv(), 5)
            if supplied != key:
                await ws.close(1008)
                return
            old, viewer = viewer, ws
            if old:
                await old.close(REPLACED, 'Another display connected')
            if latest:
                await ws.send(latest)
            await host.send('{"connected":true}')
            pulse = asyncio.create_task(beat(ws))
            async for action in ws:
                if control and viewer is ws and action in ACTIONS:
                    await host.send(json.dumps({'action': action}))
        except (TimeoutError, ConnectionClosed):
            pass
        finally:
            if pulse:
                pulse.cancel()
            if viewer is ws:
                viewer = None
                try:
                    await host.send('{"connected":false}')
                except ConnectionClosed:
                    pass

    try:
        server = await serve(watch, ips, DISPLAY_PORT, process_request=route, origins=list(origins),
                             max_size=128, close_timeout=1, ping_interval=5, ping_timeout=8)
    except OSError:
        await host.send(json.dumps({'error':'Another Cue window may already be sharing.'}))
        return
    async with server:
        await host.send(json.dumps({'url':url,'others':others,'qr':segno.make(url).png_data_uri(scale=8)}))
        awake = await asyncio.create_subprocess_exec('/usr/bin/caffeinate','-d','-w',str(os.getpid()))
        try:
            async for state in host:
                if not isinstance(state,str):
                    break
                latest = state
                control = json.loads(state).get('control') is True
                if viewer:
                    try:
                        await viewer.send(state)
                    except ConnectionClosed:
                        pass
        finally:
            # Tell the display that sharing is over, unless Cue itself is restarting.
            if host.server.is_serving():
                server.close(code=STOPPED, reason='Sharing stopped')
            if awake.returncode is None:
                awake.terminate()
                await awake.wait()
