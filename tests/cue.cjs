// Start Cue on a test port. The wireless display listens on loopback instead of the LAN.
const { spawn } = require('node:child_process')
const { once } = require('node:events')
const { chromium } = require('playwright')

const loopback = `
import asyncio, wireless
wireless.private_addresses = lambda: ['127.0.0.1']
wireless.local_name = lambda: None
import server
try:
    asyncio.run(server.main())
except KeyboardInterrupt:
    pass`

async function serve(port){
  const server = spawn('.venv/bin/python', ['-c', loopback], {
    env: {...process.env, CUE_PORT: String(port)}, stdio: ['ignore', 'pipe', 'inherit']
  })
  const [ready] = await Promise.race([once(server.stdout,'data'), once(server,'exit')])
  if(!/Cue is ready/.test(String(ready)))throw new Error('Cue did not start')
  return {
    url: 'http://127.0.0.1:' + port,
    async stop(signal='SIGTERM'){
      if(server.exitCode!==null||server.signalCode)return
      server.kill(signal)
      await once(server,'exit')
    }
  }
}

async function open(t, port, options={}){
  const server = await serve(port)
  t.after(() => server.stop())
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const context = await browser.newContext({viewport:{width:1180,height:740}, ...options})
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', err => errors.push(err.message))
  await page.goto(server.url)
  return {server, browser, context, page, errors}
}

module.exports = {serve, open}
