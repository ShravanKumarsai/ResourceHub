import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose'

const issuer = 'https://token.actions.githubusercontent.com'
const audience = 'https://resourcehub-delta.vercel.app/api/internal/evidence'
const repository = 'ShravanKumarsai/ResourceHub'
const ref = 'refs/heads/main'
const workflow = repository + '/.github/workflows/evidence-scan.yml@' + ref
const keys = createRemoteJWKSet(new URL(issuer + '/.well-known/jwks'), { timeoutDuration: 5000 })

// Trust only this repository's scanner job running on a GitHub-hosted runner.
// A fork, PR, other workflow or another branch must never see an applicant file.
export async function verifyScanner(authorization: string | null, getKey: JWTVerifyGetKey = keys) {
  if (!authorization?.startsWith('Bearer ') || authorization.length > 16384) return false
  try {
    const { payload: p } = await jwtVerify(authorization.slice(7), getKey, {
      issuer, audience, algorithms: ['RS256'], requiredClaims: ['exp', 'iat', 'sub'],
      maxTokenAge: '6m', clockTolerance: 5,
    })
    return p.repository_id === '1441134001' && p.repository === repository &&
      p.workflow_ref === workflow && (!p.job_workflow_ref || p.job_workflow_ref === workflow) &&
      p.ref === ref && p.ref_type === 'branch' && p.runner_environment === 'github-hosted' &&
      (p.event_name === 'schedule' || p.event_name === 'push' || p.event_name === 'workflow_dispatch')
  } catch {
    return false
  }
}
