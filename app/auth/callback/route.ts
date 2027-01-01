import { returnPath } from '@/lib/auth/return-path'
import { NextResponse, type NextRequest } from 'next/server'
import { accessHref, accessIntent } from '@/lib/auth/intent'
import { withResource } from '@/lib/auth/access'
import { completeRegistration } from '@/lib/auth/registration'
import { getOptionalSupabaseConfig } from '@/lib/supabase/config'
import { createClient } from '@/lib/supabase/server'

function redirectTo(path: string) {
  // A relative Location stays on the current origin behind a reverse proxy.
  return new NextResponse(null, {
    status: 303,
    headers: {
      Location: path,
      'Cache-Control': 'private, no-store',
      'Referrer-Policy': 'no-referrer',
    },
  })
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams
  const code = params.get('code')
  if (!code || code.length > 1024 || !getOptionalSupabaseConfig()) {
    return redirectTo('/login?auth_error=1')
  }

  const supabase = await createClient()
  let recovery = false
  const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
    if (event === 'PASSWORD_RECOVERY') recovery = true
  })
  try {
    const flowId = params.get('sb_flow_id')
    const { data, error } = await supabase.auth.exchangeCodeForSession(
      code, flowId ? { flowId } : undefined,
    )
    if (error || !data.user) return redirectTo('/login?auth_error=1')
    if (recovery) return redirectTo('/reset-password')
    const provider = data.user.app_metadata.provider
    const sso = typeof provider === 'string' && provider.startsWith('sso:')
    if (sso) {
      // Check Supabase's verified identity again after the PKCE exchange.
      // Neither the original typed domain nor a user-editable claim is trusted.
      const domain = data.user.email?.toLowerCase().split('@').at(-1)
      const verified = process.env.NEXT_PUBLIC_CAMPUS_SSO === 'true' && domain && data.user.email_confirmed_at
        ? await supabase.rpc('campus_sso', { p_domain: domain, p_provider: provider })
        : null
      if (verified?.error || verified?.data !== true) {
        await supabase.auth.signOut({ scope: 'local' })
        return redirectTo('/login?auth_error=1')
      }
    }
    if (sso || data.session?.provider_token || ['google', 'azure'].includes(data.user.app_metadata.provider ?? '')) {
      const resource = request.cookies.get('rh_oauth_resource')?.value
      const draft = accessIntent(Object.fromEntries(new URLSearchParams(request.cookies.get('rh_oauth_access')?.value)))
      const next = returnPath(request.cookies.get('rh_oauth_next')?.value)
      const response = redirectTo(next ?? (draft ? accessHref('/access', draft) : withResource('/auth/workspace', resource)))
      response.cookies.set('rh_oauth_next', '', { path: '/auth/callback', maxAge: 0 })
      response.cookies.set('rh_oauth_access', '', { path: '/auth/callback', maxAge: 0 })
      response.cookies.set('rh_oauth_resource', '', { path: '/auth/callback', maxAge: 0 })
      return response
    }
    return redirectTo(await completeRegistration(supabase, data.user, params))
  } finally {
    subscription.unsubscribe()
  }
}
