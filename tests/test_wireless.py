"""Exercise the actual display protocol on loopback, without a Wi-Fi listener."""
import asyncio
import json
import unittest
from unittest.mock import patch
from urllib.parse import urlsplit

from websockets.asyncio.client import connect
from websockets.exceptions import ConnectionClosedError
import wireless


class Host:
    def __init__(self):
        self.events = asyncio.Queue()
        self.states = asyncio.Queue()

    async def send(self, text):
        self.events.put_nowait(json.loads(text))

    async def event(self):
        return await asyncio.wait_for(self.events.get(), 3)

    async def __aiter__(self):
        while (state := await self.states.get()) is not None:
            yield state


class DisplayTest(unittest.IsolatedAsyncioTestCase):
    async def test_pair_and_revoke(self):
        host = Host()
        async with asyncio.TaskGroup() as tasks:
            with patch.object(wireless, 'private_address', return_value='127.0.0.1'), \
                 patch.object(wireless, 'DISPLAY_PORT', 28771):
                tasks.create_task(wireless.share(host))
                try:
                    url = urlsplit((await host.event())['url'])
                    def viewer():
                        return connect('ws://' + url.netloc + '/watch',
                                       origin='http://' + url.netloc, proxy=None)
                    async with viewer() as bad:
                        await bad.send('expired')
                        with self.assertRaises(ConnectionClosedError):
                            await asyncio.wait_for(bad.recv(), 3)
                        self.assertEqual(bad.close_code, 1008)
                    async with viewer() as good:
                        await good.send(url.fragment)
                        self.assertEqual(await host.event(), {'connected': True})
                        state = json.dumps({'script': 'Hello', 'pos': 0})
                        host.states.put_nowait(state)
                        self.assertEqual(await asyncio.wait_for(good.recv(), 3), state)
                        host.states.put_nowait(None)
                        await asyncio.wait_for(good.wait_closed(), 3)
                finally:
                    host.states.put_nowait(None)
