import test from 'node:test'
import assert from 'node:assert/strict'
import { Fight, moves } from '../src/combat'

const step = (fight:Fight,n:number) => { for(let i=0;i<n;i++) fight.step() }
test('one hit per active window, even while overlapping',()=>{
  const fight = new Fight('rookie',true)
  fight.input({action:'jab',at:0,pressed:true})
  step(fight,moves.jab.startup)
  assert.equal(fight.bot.hp,100)
  fight.step()
  assert.equal(fight.bot.hp,93)
  step(fight,30)
  assert.equal(fight.bot.hp,93)
})
test('pose and keyboard attacks traverse the same combat rules',()=>{
  const keyboard = new Fight('rookie',true), pose = new Fight('rookie',true)
  keyboard.input({action:'cross',at:0,pressed:true})
  pose.input({action:'cross',at:0})
  step(keyboard,20)
  step(pose,20)
  assert.deepEqual(keyboard.bot,pose.bot)
  assert.equal(pose.bot.hp,89)
})
test('pause freezes time and the round reaches results',()=>{
  const fight = new Fight('rookie',false,()=>.99)
  fight.pause()
  step(fight,60)
  assert.equal(fight.frame,0)
  fight.pause()
  fight.input({action:'cross',at:0})
  step(fight,3600)
  assert.equal(fight.phase,'results')
  assert.equal(fight.result,'win')
  const rematch = new Fight(fight.difficulty)
  assert.equal(rematch.player.hp,100)
  assert.equal(rematch.seconds,60)
})

test('guard reduces damage, duck evades highs, and crouching still allows low hits',()=>{
  const defend = (action:'highGuard'|'duck', attack:'jab'|'frontKick') => {
    const fight = new Fight('rookie',true)
    fight.bot.x = .55
    fight.input({action,at:0,pressed:true})
    fight.bot.attack = {move:attack,age:moves[attack].startup-1,spent:false}
    fight.step()
    return fight.player.hp
  }
  assert.equal(defend('highGuard','jab'),99)
  assert.equal(defend('duck','jab'),100)
  assert.equal(defend('duck','frontKick'),88)
})
test('training combos count accepted actions and the target does not move',()=>{
  const fight = new Fight('champion',true)
  fight.input({action:'jab',at:0})
  fight.step()
  fight.input({action:'hook',at:17})
  step(fight,20)
  assert.equal(fight.lastAction,'jab')
  for (const move of ['cross','hook'] as const) {
    fight.input({action:move,at:fight.frame*1000/60})
    step(fight,34)
  }
  assert.equal(fight.combo?.name,'One-two-hook')
  assert.equal(fight.bot.x,.8)
  assert.equal(fight.seconds,Infinity)
})
