import test from 'node:test'
import assert from 'node:assert/strict'
import {returnPath} from './return-path.ts'
test('auth continuation preserves a known target and drops private fields',()=>{
 const id='23000000-0000-4000-8000-000000000001'
 assert.equal(returnPath('/access?kind=visit&draft='+id+'&resume=1&email=private'),'/access?draft='+id+'&kind=visit&resume=1')
 assert.equal(returnPath('/projects?id='+id),'/projects?id='+id)
 assert.equal(returnPath('/security?device=private'),'/security')
 for(const path of ['/auth/callback','//outside.test','/api/account/export','/projects/../login','https://example.org','/access#secret','/resources/unknown']) assert.equal(returnPath(path),undefined)
})
