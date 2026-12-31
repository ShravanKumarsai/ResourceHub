import test from 'node:test'
import assert from 'node:assert/strict'
import { discoveryIntent } from './discovery-intent.ts'
const parse = value => discoveryIntent(value, '2028-02-28')
test('discovery extracts an IST date, duration, rate ceiling and city without replacing model numbers',()=>{
  const result = parse('Find a microscope MX500 available tomorrow for 2 hours under ₹500 near Chennai')
  assert.deepEqual(result, {q:'Find a microscope MX500',day:'2028-02-29',minutes:120,max:'499.99',open:true,city:'Chennai'})
  assert.equal(parse('Raman near New Delhi today').city,'New Delhi')
  assert.equal(parse('spectrometer up to INR 120.50 per hour').max,'120.5')
  assert.equal(parse('lens for 45 min near சென்னை').minutes,45)
})
test('quoted queries and unsupported durations are not rewritten',()=>{
  assert.equal(parse('"Available tomorrow under ₹50"').q,'Available tomorrow under ₹50')
  assert.equal(parse('SEM for 17 minutes').minutes,0)
  assert.equal(parse('laser model 750').max,'')
  assert.equal(parse('HPLC specimen').q,'HPLC specimen')
})
