import test from 'node:test'
import assert from 'node:assert/strict'
import { validOrcid, balance, statement } from './model.ts'

test('ORCID checksum detects incorrect digits without claiming verification',()=>{
  assert.equal(validOrcid('0000-0002-1825-0097'),true)
  assert.equal(validOrcid('0000-0002-1825-0098'),false)
  assert.equal(validOrcid('0000-0002-1694-233X'),true)
})
test('estimates round to paise and credit adjustments restore funds',()=>{
  assert.equal(balance({budget:100,planned:30.20,actual:70.15,adjustments:-0.50}),0.15)
})
test('a planning statement escapes spreadsheet formulas and never exports the research team',()=>{
  const csv=statement({name:'=SUM(A1:A2)',budget:500,actual:0,planned:0,adjustments:-10,unpriced:0,
    costs:[{label:'  @bad"label',amount:-10}],people:[{address:'private@example.test'}],sessions:[]})
  assert.match(csv,/"'=SUM/)
  assert.match(csv,/"'  @bad""label","",-10/)
  assert.doesNotMatch(csv,/private@example/)
})
