import assert from 'node:assert/strict'
import test from 'node:test'
import { applicationData, applicationStage, renewalStart, acceptsApplication, validEvidence } from './model.ts'

test('enrollment fields do not carry over into visiting or researcher applications', () => {
  const form = new FormData()
  for (const key of ['institution_id','home_id','resource_id','project','proposal','student_id','year','orcid','status','valid_from','valid_until']) form.set(key, ' test ')
  assert.deepEqual(applicationData('student', form), {
    kind: 'student', institution_id: 'test', valid_until: 'test', details: { student_id: 'test', year: 'test' },
  })
  assert.deepEqual(applicationData('visit', form), {
    kind: 'visit', institution_id: 'test', home_id: 'test', resource_id: 'test',
    valid_from: 'test', valid_until: 'test', details: { project: 'test', proposal: 'test' },
  })
  assert.deepEqual(applicationData('researcher', form), {
    kind: 'researcher', institution_id: 'test', resource_id: 'test',
    valid_from: 'test', valid_until: 'test', details: { project: 'test', proposal: 'test', orcid: 'test' },
  })
  form.set('domain', 'Example.EDU')
  assert.deepEqual(applicationData('institution', form), {kind: 'institution', details: { domain: 'example.edu' }})
})

test('equipment options respect host policy and confirmed partnerships', () => {
  assert.equal(acceptsApplication('partners','visit',false), false)
  assert.equal(acceptsApplication('partners','visit',true), true)
  assert.equal(acceptsApplication('partners','researcher',true), false)
  assert.equal(acceptsApplication('restricted','visit',true), false)
  assert.equal(acceptsApplication('restricted','researcher',false), true)
  for (const kind of ['visit','researcher']) {
    assert.equal(acceptsApplication('internal',kind,true), false)
    assert.equal(acceptsApplication('department',kind,true), false)
    assert.equal(acceptsApplication('external',kind,false), true)
  }
})

test('applicants can distinguish endorsement, host review and inclusive date boundaries', () => {
  const request = {kind:'visit',status:'pending',valid_from:'2027-03-01',valid_until:'2027-03-02'}
  assert.match(applicationStage(request, '2027-02-20'), /home/)
  assert.match(applicationStage({...request,status:'endorsed'}, '2027-02-20'), /host/)
  request.status='approved'
  assert.match(applicationStage(request, '2027-02-20'), /upcoming/)
  assert.equal(applicationStage(request, '2027-03-02'), 'Approved')
  assert.equal(applicationStage(request, '2027-03-03'), 'Expired')
  assert.equal(applicationStage({...request,status:'revoked'}, '2027-03-03'), 'Revoked')
  assert.equal(applicationStage({...request,kind:'institution'}, '2027-03-03'), 'Approved')
})

test('only PDF uploads within the private bucket limit pass preflight', async () => {
  const file = content => new File([content], 'evidence.pdf', {type:'application/pdf'})
  assert.equal(await validEvidence(file('%PDF-1.7')), true)
  assert.equal(await validEvidence(file('wrong')), false)
  assert.equal(await validEvidence(file('%PDF-' + ' '.repeat(5*1024*1024))), false)
})

test('corrections reopen the same case and renewals start after the last covered day', () => {
  assert.equal(applicationStage({status:'correction',kind:'student'},'2027-01-01'),'Changes requested')
  assert.equal(renewalStart('2026-12-31','2026-12-30'),'2027-01-01')
  assert.equal(renewalStart('2026-12-31','2027-01-04'),'2027-01-04')
  assert.equal(renewalStart('2028-02-28','2028-02-27'),'2028-02-29')
})

test('project links stay with researcher proposals and cannot carry a decision', () => {
  const form = new FormData()
  form.set('project_id', 'project')
  form.set('status', 'approved')
  assert.deepEqual(applicationData('researcher',form).details,{ project_id:'project' })
  assert.deepEqual(applicationData('student',form).details,{})
})
