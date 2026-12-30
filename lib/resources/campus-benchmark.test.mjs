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

test('p75 groups use broad route and screen labels without retaining private paths',async()=>{
  const {groupFor,summarizeGroups}=await import('./campus-benchmark.ts')
  const a=groupFor('/owner/lab/secret?case=123',375,'India')
  const b=groupFor('/student/bookings/secret',1200,'Outside India')
  const groups=summarizeGroups([{...a,LCP:1800},{...b,LCP:3000},{...a,LCP:2200},{LCP:99,route:'secret',device:'secret',region:'secret'}])
  assert.equal(groups.length,3)
  assert.equal(groups[0].label,'owner · phone · India')
  assert.equal(groups[0].metrics[0].p75,2200)
  assert.equal(groups[1].label,'student · desktop · Outside India')
  assert.equal(JSON.stringify(groups).includes('secret'),false)
})
