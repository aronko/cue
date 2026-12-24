// Pair a second browser page as the iPad, over loopback instead of Wi-Fi.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { serve, open } = require('./cue.cjs')

test('wireless display', {timeout:90000}, async t => {
  const port = 28774
  const { server, browser, page, errors } = await open(t, port)
  const position = () => page.evaluate(() => pos)
  await page.evaluate(() => useScript(Array.from({length:8},(_,i)=>'This is paragraph '+(i+1)+'.').join('\n\n')))
  await page.click('#pair')
  await page.waitForSelector('#qr', {state:'visible'})
  const link = await page.textContent('#address')
  assert.match(link, /^http:\/\/127\.0\.0\.1:8770\/#[\w-]{32}$/)
  assert.equal(await page.isChecked('#control'), false)

  const context = await browser.newContext({viewport:{width:1024,height:768}, hasTouch:true})
  const ipad = await context.newPage()
  ipad.on('pageerror', err => errors.push(err.message))
  await ipad.goto(link)
  await ipad.waitForFunction(() => nodes.length)
  await page.waitForFunction(() => document.getElementById('pair').textContent==='iPad ✓')
  const allow = async on => {
    await page.click('#pair')
    await page.setChecked('#control', on)
    await page.click('#donePair')
  }

  await t.test('follows the reader', async () => {
    await page.evaluate(() => transcript('this is paragraph one this is',true))
    await ipad.waitForFunction(() => pos===5 && document.querySelector('.matched')?.textContent==='is')
  })

  await t.test('keeps the screen awake with an audible, unlooped video after a tap', async () => {
    assert.equal(await ipad.isVisible('#awake'), true)
    const played = ipad.evaluate(() => new Promise(done => {
      const play = HTMLMediaElement.prototype.play
      HTMLMediaElement.prototype.play = function(){window.awakeVideo=this;done({muted:this.muted,loop:this.loop,type:this.tagName});return play.call(this)}
    }))
    await ipad.touchscreen.tap(500,700)
    assert.deepEqual(await played, {muted:false,loop:false,type:'VIDEO'})
    await ipad.waitForFunction(() => window.awakeVideo.currentTime>0)
  })

  await t.test('is view only by default', async () => {
    assert.equal(await ipad.isVisible('#controls'), false)
    await ipad.keyboard.press('PageDown')
    await ipad.waitForTimeout(150)
    assert.equal(await position(), 5)
  })

  await t.test('controls the reader once allowed', async () => {
    await page.evaluate(() => command('restart'))
    await allow(true)
    await ipad.waitForSelector('#controls', {state:'visible'})
    assert.equal(await ipad.isDisabled('#toggle'), true)
    await ipad.click('[data-press=down]')
    await page.waitForFunction(() => pos===4)
    await ipad.keyboard.press('PageDown')
    await page.waitForFunction(() => pos===8)
    await ipad.keyboard.press('ArrowUp')
    await page.waitForFunction(() => pos===4)
    await ipad.click('[data-press=back]')
    await page.waitForFunction(() => pos===0)
    await ipad.keyboard.press('ArrowRight')
    await page.waitForFunction(() => pos===4)
    await ipad.click('[data-press=restart]')
    await page.waitForFunction(() => pos===0)
    await ipad.touchscreen.tap(500,200)
    assert.equal(await ipad.isVisible('#controls'), false)
    await ipad.touchscreen.tap(500,200)
    assert.equal(await ipad.isVisible('#controls'), true)
  })

  await t.test('pauses and resumes a listening reader', async () => {
    await page.evaluate(() => {session={};status()})
    await ipad.waitForFunction(() => !document.getElementById('toggle').disabled)
    await ipad.keyboard.press('Space')
    await ipad.waitForFunction(() => document.getElementById('toggle').textContent==='Resume')
    assert.equal(await page.evaluate(() => paused), true)
    await ipad.click('#toggle')
    await ipad.waitForFunction(() => document.getElementById('toggle').textContent==='Pause')
    await page.evaluate(() => {session=null;status()})
  })

  await t.test('cannot move the script under an edit preview', async () => {
    await page.evaluate(() => transcript('prompter remove this sentence',true))
    await ipad.waitForSelector('#review', {state:'visible'})
    await ipad.keyboard.press('PageDown')
    await ipad.waitForTimeout(150)
    assert.equal(await position(), 0)
    await page.evaluate(() => transcript('prompter cancel',true))
    await ipad.waitForSelector('#review', {state:'hidden'})
  })

  await t.test('stops obeying as soon as control is turned off', async () => {
    await allow(false)
    await ipad.waitForSelector('#controls', {state:'hidden'})
    await ipad.keyboard.press('PageDown')
    await ipad.waitForTimeout(150)
    assert.equal(await position(), 0)
  })

  await t.test('keeps the words up and reconnects after a restart', async () => {
    await server.stop('SIGINT')
    await ipad.waitForFunction(() => document.getElementById('connection').textContent==='Reconnecting to Mac…')
    assert.equal(await ipad.evaluate(() => document.getElementById('connection').classList.contains('brief')), true)
    assert.equal(await ipad.isVisible('.current'), true)
    const restarted = await serve(port)
    t.after(() => restarted.stop())
    await ipad.waitForFunction(() => document.getElementById('connection').textContent==='Connected', null, {timeout:15000})
    await ipad.waitForSelector('#connection', {state:'hidden'})
    await page.evaluate(() => command('down'))
    await ipad.waitForFunction(() => pos===4)
    assert.equal(await page.textContent('#address'), link)
  })

  await t.test('notices a connection that goes silent', async () => {
    await ipad.evaluate(() => {
      const now = Date.now
      Date.now = () => now()+10000
      setTimeout(() => {Date.now = now},1500)
    })
    await ipad.waitForFunction(() => document.getElementById('connection').textContent==='Reconnecting to Mac…')
    await ipad.waitForFunction(() => document.getElementById('connection').hidden, null, {timeout:15000})
  })

  await t.test('ends for good when sharing stops', async () => {
    await page.click('#pair')
    await page.click('#unpair')
    await ipad.waitForFunction(() => /^Display ended/.test(document.getElementById('connection').textContent))
    assert.equal(await ipad.evaluate(() => copy.childElementCount), 0)
    await ipad.touchscreen.tap(500,200)
    assert.equal(await ipad.evaluate(() => window.awakeVideo.paused), true)
    assert.equal(await ipad.isVisible('#awake'), false)
    assert.equal(await page.textContent('#pair'), 'iPad')
    await page.click('#pair')
    await page.waitForSelector('#qr', {state:'visible'})
    assert.notEqual(await page.textContent('#address'), link)
    const late = await context.newPage()
    await late.goto(link)
    await late.waitForFunction(() => /^Display ended/.test(document.getElementById('connection').textContent))
  })
  assert.deepEqual(errors, [])
})
