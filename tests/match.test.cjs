// Follow scripts word by word without a browser.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const Match = require('../public/match.js')

// Read speech aloud from a starting word and return the word Cue lands on.
function reader(script){
  const words = script.split(/\s+/)
  const units = Match.units(words)
  const state = {
    at: 0,
    heard: [],
    say(speech, options={back:true}){
      for(const word of Match.hear(speech)){
        state.heard = [...state.heard, word].slice(-Match.RECENT)
        const target = Match.align(units, state.at, state.heard, options)
        if(target >= 0)state.at = target
      }
      return words[units[state.at].node]
    },
    jump(text){
      state.at = units.findIndex(unit => words[unit.node] === text)
      state.heard = []
      assert.notEqual(state.at, -1)
    }
  }
  return state
}
const follow = (script, speech) => reader(script).say(speech)

test('tolerates near misses from the recognizer', () => {
  assert.equal(follow('Our quarterly revenue climbed steadily again', 'our quarterly revenues climb steadily'), 'steadily')
  assert.equal(follow('Please welcome Katherine to the stage', 'please welcome catherine'), 'Katherine')
  assert.equal(follow('Please welcome Katherine to the stage', 'please welcome banana'), 'welcome')
})

test('treats homophones as the same word', () => {
  assert.equal(follow('They left their two coats over there', "they left they're too coats over their"), 'there')
  assert.equal(follow('Four people know the right way', 'for people no the write weigh'), 'way')
})

test('matches digits with spoken numbers', () => {
  for(const [written, spoken] of [
    ['25', 'twenty five'], ['100', 'one hundred'], ['100', 'a hundred'], ['1,500', 'fifteen hundred'],
    ['1,250', 'one thousand two hundred and fifty'], ['2026', 'twenty twenty six'], ['2026', 'two thousand and twenty six'],
    ['1905', 'nineteen oh five'], ['21st', 'twenty first'], ['12th', 'twelfth'], ['90s', 'nineties'], ['50%', 'fifty percent'],
    ['$25', 'twenty five dollars'], ['$4.99', 'four ninety nine'], ['3.5', 'three point five'], ['3:30', 'three thirty'], ['911', 'nine one one']
  ]){
    assert.equal(follow(`we counted ${written} exactly`, `we counted ${spoken}`), written, `${written} as ${spoken}`)
    assert.equal(follow(`we counted ${written} exactly`, `we counted ${spoken} exactly`), 'exactly', `${written} as ${spoken}`)
  }
  assert.equal(follow('we need twenty five chairs', 'we need 25 chairs'), 'chairs')
})

test('matches split, joined and hyphenated words', () => {
  assert.equal(follow('This teleprompter cannot fail', 'this tele prompter can not fail'), 'fail')
  assert.equal(follow('This tele prompter can not fail', 'this teleprompter cannot fail'), 'fail')
  assert.equal(follow('A well-known e-mail — really', 'a well known email really'), 'really')
})

test('ignores filler words but still follows them when written', () => {
  assert.equal(follow('Read at your own pace today', 'um read uh at like your er um own pace'), 'pace')
  assert.equal(follow('Read at your own pace', 'read at your um'), 'your')
  assert.equal(follow('It feels like home', 'it feels like'), 'like')
})

test('follows a word that is still being spoken', () => {
  assert.equal(reader('Some extraordinary things').say('some extra', {unfinished:true}), 'extraordinary')
  assert.equal(reader('Some extraordinary things').say('some extra', {unfinished:false}), 'Some')
  assert.equal(reader('We sold 25 today').say('we sold twenty', {unfinished:true}), '25')
})

const long = `Welcome to the studio everyone. Today we explore how tides shape the coastline.
The harbor wakes before sunrise and the boats leave together. Fishermen check weathered nets along the old stone pier.
Meanwhile the lighthouse keeper records every passing vessel in a leather journal.
By afternoon the market fills with bread and oranges and gossip. Children chase gulls between crowded wooden stalls.
When evening settles the musicians gather beside the fountain to rehearse their slow familiar songs.`

test('stays put for stray words that also appear further ahead', () => {
  const read = reader(long)
  read.say('welcome to the studio')
  assert.equal(read.say('the and the'), 'studio')
  assert.equal(read.say('lighthouse'), 'studio')
  assert.equal(read.say('bread and'), 'studio')
  assert.equal(read.say('everyone today we'), 'we')
})

test('skips ahead once enough words agree', () => {
  const read = reader(long)
  read.say('welcome to the studio')
  assert.equal(read.say('children chase gulls between'), 'studio')
  assert.equal(read.say('crowded'), 'crowded')
})

test('counts a long number as one word of evidence', () => {
  const read = reader('Open ports 28769 to 28774 first. Then pair the second display over the usual loopback port 8770 and wait.')
  read.say('open ports twenty eight thousand seven hundred sixty nine to')
  assert.equal(read.say('twenty eight thousand seven hundred seventy'), 'to')
  assert.equal(read.say('four first'), 'first.')
})

test('returns to an earlier line after about five matching words', () => {
  const read = reader(long)
  read.jump('rehearse')
  assert.equal(read.say('rehearse their slow'), 'slow')
  assert.equal(read.say('fishermen check weathered nets'), 'slow')
  assert.equal(read.say('along'), 'along')
  assert.equal(read.say('the old stone pier'), 'pier.')
})

test('goes back only when the earlier line is certain and nearby', () => {
  const read = reader(long)
  read.jump('rehearse')
  assert.equal(read.say('fishermen checked whether it knits along', {back:true}), 'rehearse')
  read.jump('rehearse')
  assert.equal(read.say('fishermen check weathered nets along', {back:false}), 'rehearse')
  const repeated = reader('We will never give up today. ' + 'Filler words sit quietly here. '.repeat(2) +
    'We will never give up today. Then something else entirely happens afterwards.')
  repeated.jump('entirely')
  assert.equal(repeated.say('we will never give up today'), 'entirely')
  const far = reader('Fishermen check weathered nets along the pier. ' + Array.from({length:200},(_,i)=>'w'+'abcdefghij'[i%10]+'xyz'[i%3]).join(' ') + ' finish')
  far.jump('finish')
  assert.equal(far.say('fishermen check weathered nets along the pier'), 'finish')
})

test('keeps its place when a refrain repeats', () => {
  const read = reader('We fight on the beaches. We fight on the landing grounds. We fight in the fields.')
  assert.equal(read.say('we fight on the'), 'the')
  assert.equal(read.at, 3)
  read.say('beaches we fight on the')
  assert.equal(read.at, 8)
})

test('handles accents, symbols and scripts with nothing to say', () => {
  assert.equal(follow('The café & bar opens', 'the cafe and bar'), 'bar')
  assert.equal(Match.align(Match.units(['—','•']), 0, ['hello']), -1)
  assert.equal(Match.align(Match.units(['hello']), 0, []), -1)
})
