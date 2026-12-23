// Capture a sample script in an isolated browser with a simulated microphone.
const { chromium } = require('playwright')
;(async () => {
  const browser = await chromium.launch({args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']})
  try {
    const page = await browser.newPage({viewport:{width:1200,height:710},deviceScaleFactor:1.5})
    await page.goto('http://127.0.0.1:28770/')
    await page.click('#edit')
    await page.fill('#editor textarea', [
      'Let’s try a take.',
      'Read at your own pace.',
      'When you pause, the words wait for you.',
      'Want another take?',
      'Say “Prompter, back to the top.”'
    ].join('\n'))
    await page.click('#save')
    await page.click('#start')
    await page.waitForFunction(() => document.getElementById('status').textContent==='Listening')
    await page.evaluate(() => transcript('lets try a take read at your own', true))
    await page.mouse.move(1199,709)
    await page.waitForSelector('#halo',{state:'hidden'})
    await page.waitForSelector('#note',{state:'hidden'})
    await page.screenshot({path:'docs/reader.png'})
  } finally {
    await browser.close()
  }
})().catch(err => {console.error(err); process.exitCode=1})
