import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPair, SignJWT } from 'jose'
import { verifyScanner } from './scan-identity.ts'

test('only the scheduled, pushed or manually triggered scanner on main can process evidence', async () => {
  const { publicKey, privateKey } = await generateKeyPair('RS256')
  const claims = {
    iss: 'https://token.actions.githubusercontent.com',
    aud: 'https://resourcehub-delta.vercel.app/api/internal/evidence',
    repository_id: '1441134001', repository: 'ShravanKumarsai/ResourceHub',
    ref: 'refs/heads/main', ref_type: 'branch', runner_environment: 'github-hosted',
    workflow_ref: 'ShravanKumarsai/ResourceHub/.github/workflows/evidence-scan.yml@refs/heads/main',
    event_name: 'schedule', sub: 'repo:ShravanKumarsai/ResourceHub:ref:refs/heads/main',
  }
  async function check(patch, valid) {
    const signed = await new SignJWT({ ...claims, ...patch }).setProtectedHeader({ alg: 'RS256' })
      .setIssuedAt().setExpirationTime('5m').sign(privateKey)
    assert.equal(await verifyScanner('Bearer ' + signed, async () => publicKey), valid)
  }
  for (const event_name of ['push', 'schedule', 'workflow_dispatch']) await check({event_name}, true)
  for (const patch of [{ref:'refs/heads/test'}, {repository_id:'123'}, {event_name:'pull_request_target'},
    {workflow_ref:'other'}, {job_workflow_ref:'other'}, {aud:'other'}, {iss:'other'}, {runner_environment:'self-hosted'}]) {
    await check(patch, false)
  }
  assert.equal(await verifyScanner(null), false)
  assert.equal(await verifyScanner('Bearer invalid'), false)
})
