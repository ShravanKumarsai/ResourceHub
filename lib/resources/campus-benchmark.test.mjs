import {test} from 'node:test'
import assert from 'node:assert/strict'
import {cleanSamples,summarizeSamples} from './campus-benchmark.ts'

test('local benchmark keeps only bounded numeric metrics and ignores private fields',()=>{
  const bad = {id:'secret',url:'/bookings?student=123',node:'input',INP:-5,CLS:'0.2',TTFB:Infinity,LCP:122.6}
  assert.deepEqual(cleanSamples([bad,null,{},false]),[{LCP:123}])
  assert.equal(cleanSamples(Array(120).fill(bad)).length,100)
  assert.equal(JSON.stringify(summarizeSamples([bad])).includes('secret'),false)
})

test('p75 uses nearest rank per metric, preserving zero and missing values',()=>{
  const summary = summarizeSamples([{LCP:3100,CLS:0},{LCP:1000},{LCP:2500},{LCP:1800}])
  assert.equal(summary[0].p75,2500)
  assert.equal(summary[1].p75,null)
  assert.equal(summary[2].p75,0)
  assert.equal(summary[2].count,1)
})
