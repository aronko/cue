// Ad-lib around a script and check what Cue writes into it.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { open } = require('./cue.cjs')

test('riffing', {timeout:60000}, async t => {
  const { page, errors } = await open(t, 28775)
  const story = 'Welcome to the studio everyone. Today we counted 25 boats in the harbor before sunrise.\n\n'+
    'Fishermen check weathered nets along the old stone pier.\n\nThen the market fills with bread and oranges.'
  const load = (text=story) => page.evaluate(text => {stop();useScript(text);carry='';if(!riffing)$('riff').click()}, text)
  const say = text => page.evaluate(text => {
    // Deliver growing partial results before the final one, as Vosk does.
    const words = text.split(' ')
    for(let n=1;n<=words.length;n++)transcript(words.slice(0,n).join(' '),false)
    transcript(text,true)
  }, text)
  const script = () => page.evaluate(() => script)
  const word = () => page.evaluate(() => nodes[pos].textContent)
  const without = (from, to) => story.replace(from, to)

  await t.test('is off until asked for', async () => {
    await page.evaluate(text => useScript(text), story)
    await say('welcome to the studio everyone it is freezing cold out here this morning today we counted twenty five boats')
    assert.equal(await script(), story)
  })

  await t.test('adds a sentence between two sentences and undoes it', async () => {
    await load()
    await say("welcome to the studio everyone um i'm so glad you made it out today we counted twenty five boats")
    const added = without('everyone. ', "everyone. I'm so glad you made it out. ")
    assert.equal(await script(), added)
    assert.equal(await word(), 'boats')
    assert.equal(await page.evaluate(() => localStorage.cueScript), added)
    await say('in the harbor before sunrise')
    assert.equal(await word(), 'sunrise.')
    await say('prompter undo')
    assert.equal(await script(), story)
    assert.equal(await word(), 'sunrise.')
    await say('fishermen check weathered nets')
    assert.equal(await word(), 'nets')
    assert.equal(await script(), story)
  })

  await t.test('waits for the return, across pauses', async () => {
    await load()
    await say('welcome to the studio everyone')
    await say('it is freezing cold out here')
    await say('and nobody brought any coffee')
    assert.equal(await script(), story)
    await say('today we counted twenty five boats')
    assert.equal(await script(), without('everyone. ', 'everyone. It is freezing cold out here and nobody brought any coffee. '))
  })

  await t.test('replaces the part that was passed over', async () => {
    await load()
    await say('welcome to the studio everyone today we counted twenty five boats in the harbor before sunrise')
    await say('nobody here has slept since tuesday')
    await say('then the market fills with bread')
    assert.equal(await script(), without('Fishermen check weathered nets along the old stone pier.', 'Nobody here has slept since tuesday.'))
    assert.equal(await word(), 'bread')
  })

  await t.test('replaces the end of a sentence', async () => {
    await load()
    await say('welcome to the studio everyone today we counted twenty five boats drifting around with nobody aboard')
    await say('fishermen check weathered nets')
    assert.equal(await script(), without('in the harbor before sunrise.', 'drifting around with nobody aboard.'))
  })

  await t.test('undoes several riffs one at a time', async () => {
    await load()
    await say('welcome to the studio everyone it is freezing cold out here today we counted twenty five boats in the harbor before sunrise nobody has slept since tuesday fishermen check weathered nets')
    const second = without('sunrise.', 'sunrise. Nobody has slept since tuesday.')
    assert.equal(await script(), second.replace('everyone.', 'everyone. It is freezing cold out here.'))
    assert.equal(await word(), 'nets')
    await page.click('#undo')
    assert.equal(await script(), second)
    await page.click('#undo')
    assert.equal(await script(), story)
    assert.equal(await word(), 'nets')
    assert.equal(await page.isVisible('#undo'), false)
  })

  await t.test('ignores plain reading, stumbles, retakes and misheard lines', async () => {
    for(const take of [
      ['welcome to the studio everyone today we counted twenty five boats in the harbor before sunrise','fishermen check weathered nets along the old stone pier then the market fills with bread and oranges'],
      ['welcome to the um uh studio everyone so yeah today we counted twenty five boats'],
      ['welcome to the studio everyone today we counted welcome to the studio everyone today we counted twenty five boats in the harbor'],
      ['welcome to the studio everyone today we counted twenty five boats in the harbor before sunrise','fisher man shack whether did nets a long the old stone pier then the market fills'],
      ['welcome to the studio everyone fishermen check weathered nets along the old stone pier'],
      ['welcome to the studio everyone','then the market fills with bread and oranges','okay cut that was a good one i think','should we go again'],
    ]){
      await load()
      for(const line of take)await say(line)
      assert.equal(await script(), story, take.join(' / '))
    }
  })

  await t.test('drops talk before a click, a command or a pause', async () => {
    for(const interrupt of ['prompter top','prompter pause']){
      await load()
      await say('welcome to the studio everyone')
      await say('hang on is this thing even recording')
      await say(interrupt)
      await say('prompter resume')
      await say('welcome to the studio everyone today we counted twenty five boats')
      assert.equal(await script(), story, interrupt)
    }
    await load()
    await say('welcome to the studio everyone hang on is this thing even recording')
    await page.locator('#copy span', {hasText:'Fishermen'}).click()
    await say('fishermen check weathered nets along the old stone pier')
    assert.equal(await script(), story)
  })

  await t.test('riffs again after resuming keep the last word read', async () => {
    await load()
    await say('welcome to the studio everyone')
    await say('prompter pause')
    await say('prompter resume')
    await say('it is freezing cold out here today we counted twenty five boats')
    assert.equal(await script(), without('everyone.', 'everyone. It is freezing cold out here.'))
  })

  await t.test('leaves out a long conversation and keeps following', async () => {
    await load()
    await say('welcome to the studio everyone')
    await page.evaluate(() => {
      for(let i=0;i<70;i++)transcript('granite purple window under seven quiet clouds again tomorrow maybe',true)
    })
    assert.ok(await page.evaluate(() => trail.length<=600))
    await say('today we counted twenty five boats in the harbor before sunrise')
    assert.equal(await script(), story)
    assert.equal(await word(), 'sunrise.')
    await say('nobody here has slept since tuesday')
    await say('fishermen check weathered nets')
    assert.equal(await script(), without('sunrise.', 'sunrise. Nobody here has slept since tuesday.'))
  })

  await t.test('stays quick with a long script and a long riff', async () => {
    const filler = Array.from({length:300},(_,i)=>'Topic '+(i+1)+' covers harbors, engines and weather patterns.').join(' ')
    await load(story+'\n\n'+filler)
    await say('welcome to the studio everyone')
    const ms = await page.evaluate(() => {
      for(let i=0;i<200;i++)trail.push({word:['granite','is','the','purple'][i%4],raw:'granite'})
      const began = performance.now()
      saveRiffs()
      return performance.now()-began
    })
    t.diagnostic('200 riffed words: '+Math.round(ms)+' ms')
    assert.ok(ms<400, ms+' ms')
  })
  assert.deepEqual(errors, [])
})
