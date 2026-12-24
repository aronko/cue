"""Exercise the actual display protocol on loopback, without a Wi-Fi listener."""
import asyncio
import contextlib
import json
import unittest
from types import SimpleNamespace
from unittest.mock import patch
from urllib.parse import urlsplit
from urllib.request import Request, urlopen
from urllib.error import HTTPError

from websockets.asyncio.client import connect
from websockets.exceptions import ConnectionClosed, ConnectionClosedError, InvalidStatus
import wireless

PORT = 28771


class Host:
    def __init__(self, resume=None):
        self.events = asyncio.Queue()
        self.states = asyncio.Queue()
        self.serving = True
        self.server = SimpleNamespace(is_serving=lambda: self.serving)
        self.states.put_nowait(json.dumps({'resume': resume}))

    async def send(self, text):
        self.events.put_nowait(json.loads(text))

    async def event(self):
        return await asyncio.wait_for(self.events.get(), 3)

    async def recv(self):
        return await self.states.get()

    async def __aiter__(self):
        while (state := await self.states.get()) is not None:
            yield state

    def publish(self, **state):
        text = json.dumps({'script': 'Hello', 'pos': 0, **state})
        self.states.put_nowait(text)
        return text

    def close(self):
        self.states.put_nowait(None)


@contextlib.asynccontextmanager
async def sharing(host, name=None):
    with patch.object(wireless, 'private_addresses', return_value=['127.0.0.1']), \
         patch.object(wireless, 'local_name', return_value=name), \
         patch.object(wireless, 'DISPLAY_PORT', PORT):
        async with asyncio.TaskGroup() as tasks:
            tasks.create_task(wireless.share(host))
            try:
                yield await host.event()
            finally:
                host.close()


def viewer(address=f'127.0.0.1:{PORT}', origin=None):
    return connect(f'ws://{address}/watch', origin=origin or f'http://{address}', proxy=None, host='127.0.0.1', port=PORT)


def key(event):
    return urlsplit(event['url']).fragment


async def receive(ws):
    return await asyncio.wait_for(ws.recv(), 3)


class DisplayTest(unittest.IsolatedAsyncioTestCase):
    async def test_pair_and_revoke(self):
        host = Host()
        async with sharing(host) as event:
            async with viewer() as bad:
                await bad.send('expired')
                with self.assertRaises(ConnectionClosedError):
                    await receive(bad)
                self.assertEqual(bad.close_code, 1008)
            async with viewer() as good:
                await good.send(key(event))
                self.assertEqual(await host.event(), {'connected': True})
                state = host.publish()
                self.assertEqual(await receive(good), state)
                host.close()
                await asyncio.wait_for(good.wait_closed(), 3)
                self.assertEqual(good.close_code, wireless.STOPPED)

    async def test_new_viewer_replaces_the_old_one(self):
        host = Host()
        async with sharing(host) as event:
            async with viewer() as first, viewer() as second:
                await first.send(key(event))
                self.assertEqual(await host.event(), {'connected': True})
                state = host.publish()
                self.assertEqual(await receive(first), state)
                await second.send(key(event))
                self.assertEqual(await receive(second), state)
                await asyncio.wait_for(first.wait_closed(), 3)
                self.assertEqual(first.close_code, wireless.REPLACED)

    async def test_control_is_off_until_allowed(self):
        host = Host()
        async with sharing(host) as event:
            async with viewer() as ipad:
                await ipad.send(key(event))
                self.assertEqual(await host.event(), {'connected': True})

                async def press(action, **state):
                    # The state has reached the iPad once the server has applied it.
                    sent = host.publish(**state)
                    self.assertEqual(await receive(ipad), sent)
                    await ipad.send(action)
                    await asyncio.sleep(.05)
                await press('down')
                await press('down', control=False)
                await press('down', control='yes')
                await press('erase', control=True)
                await press('up', control=True)
                self.assertEqual(await host.event(), {'action': 'up'})
                await press('down', control=False)
                self.assertTrue(host.events.empty())

    async def test_restart_keeps_the_link_and_stop_revokes_it(self):
        first = Host()
        async with sharing(first) as event:
            async with viewer() as ipad:
                await ipad.send(key(event))
                await first.event()
                first.serving = False
                first.close()
                await asyncio.wait_for(ipad.wait_closed(), 3)
                self.assertEqual(ipad.close_code, 1001)
        async with sharing(Host(resume=key(event))) as resumed:
            self.assertEqual(resumed['url'], event['url'])
        async with sharing(Host()) as fresh:
            self.assertNotEqual(key(fresh), key(event))
        async with sharing(Host(resume='guess')) as weak:
            self.assertRegex(key(weak), r'^[\w-]{32}$')

    async def test_heartbeat_reaches_an_idle_display(self):
        host = Host()
        with patch.object(wireless, 'HEARTBEAT', .02):
            async with sharing(host) as event:
                async with viewer() as ipad:
                    await ipad.send(key(event))
                    self.assertEqual(await receive(ipad), '{}')

    async def test_only_known_names_and_files_are_served(self):
        async with sharing(Host(), 'Studio.local') as event:
            self.assertEqual(event['others'], [f'http://Studio.local:{PORT}/#{key(event)}'])

            def get(path, name):
                request = Request(f'http://127.0.0.1:{PORT}{path}', headers={'Host': f'{name}:{PORT}'})
                try:
                    with urlopen(request, timeout=3) as response:
                        return response.status, response.headers, response.read()
                except HTTPError as error:
                    return error.code, error.headers, b''
            status, headers, page = await asyncio.to_thread(get, '/', 'studio.local')
            self.assertEqual(status, 200)
            self.assertIn(b'Cue', page)
            self.assertIn(f'ws://studio.local:{PORT}', headers['Content-Security-Policy'])
            status, headers, video = await asyncio.to_thread(get, '/awake.mp4', '127.0.0.1')
            self.assertEqual((status, headers['Content-Type'], video[4:8]), (200, 'video/mp4', b'ftyp'))
            self.assertEqual((await asyncio.to_thread(get, '/', 'evil.example'))[0], 403)
            self.assertEqual((await asyncio.to_thread(get, '/server.py', '127.0.0.1'))[0], 404)
            async with viewer(f'studio.local:{PORT}') as ipad:
                await ipad.send(key(event))
            with self.assertRaises((InvalidStatus, ConnectionClosed)):
                async with viewer(origin='http://evil.example'):
                    pass

    async def test_reports_a_missing_network(self):
        host = Host()
        with patch.object(wireless, 'private_addresses', return_value=[]):
            await wireless.share(host)
        self.assertIn('private Wi-Fi or Ethernet', (await host.event())['error'])


IFCONFIG = """\
lo0: flags=8049<UP,LOOPBACK,RUNNING,MULTICAST> mtu 16384
	inet 127.0.0.1 netmask 0xff000000
en0: flags=8863<UP,BROADCAST,SMART,RUNNING,SIMPLEX,MULTICAST> mtu 1500
	ether 00:00:00:00:00:00
	status: inactive
en1: flags=8863<UP,BROADCAST,SMART,RUNNING,SIMPLEX,MULTICAST> mtu 1500
	inet6 fe80::1%en1 prefixlen 64 secured scopeid 0xb
	inet 192.168.1.20 netmask 0xffffff00 broadcast 192.168.1.255
	status: active
en7: flags=8863<UP,BROADCAST,SMART,RUNNING,SIMPLEX,MULTICAST> mtu 1500
	inet 10.0.0.7 netmask 0xffffff00 broadcast 10.0.0.255
	status: active
en8: flags=8863<UP,BROADCAST,SMART,RUNNING,SIMPLEX,MULTICAST> mtu 1500
	inet 169.254.3.4 netmask 0xffff0000 broadcast 169.254.255.255
	status: active
en9: flags=8863<UP,BROADCAST,SMART,RUNNING,SIMPLEX,MULTICAST> mtu 1500
	inet 203.0.113.9 netmask 0xffffff00 broadcast 203.0.113.255
	status: active
bridge100: flags=8a63<UP,BROADCAST,SMART,RUNNING,ALLMULTI,SIMPLEX,MULTICAST> mtu 1500
	inet 192.168.64.1 netmask 0xffffff00 broadcast 192.168.64.255
	status: active
utun4: flags=8051<UP,POINTOPOINT,RUNNING,MULTICAST> mtu 1380
	inet 10.8.0.2 --> 10.8.0.1 netmask 0xffffffff
"""


class AddressTest(unittest.TestCase):
    def addresses(self, default):
        answers = {'/sbin/ifconfig': IFCONFIG, '/sbin/route': f'  interface: {default}\n' if default else ''}
        with patch.object(wireless, 'run', side_effect=lambda command, *_: answers[command]):
            return wireless.private_addresses()

    def test_prefers_the_default_route(self):
        self.assertEqual(self.addresses('en7'), ['10.0.0.7', '192.168.1.20', '192.168.64.1'])

    def test_works_without_en0_or_a_usable_default_route(self):
        for default in (None, 'utun4'):
            self.assertEqual(self.addresses(default), ['192.168.1.20', '10.0.0.7', '192.168.64.1'])

    def test_survives_missing_tools(self):
        with patch.object(wireless.subprocess, 'run', side_effect=OSError):
            self.assertEqual(wireless.private_addresses(), [])
            self.assertIsNone(wireless.local_name())

    def test_local_name(self):
        for answer, name in {'Studio-Mac\n': 'Studio-Mac.local', '': None, 'bad name': None}.items():
            with patch.object(wireless, 'run', return_value=answer):
                self.assertEqual(wireless.local_name(), name)


if __name__ == '__main__':
    unittest.main()
