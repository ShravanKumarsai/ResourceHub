import { returnPath } from './lib/auth/return-path'
import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { getOptionalSupabaseConfig } from './lib/supabase/config'

export async function proxy(request: NextRequest) {
  request.headers.set('x-rh-return', returnPath(request.nextUrl.pathname + request.nextUrl.search) ?? '')
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64")
  const policy = `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' ${process.env.NODE_ENV === "development" ? "'unsafe-eval'" : ""}; worker-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'`
  request.headers.set("Content-Security-Policy", policy)
  const headers = new Headers({ "Content-Security-Policy": policy })
  // Static PWA metadata never renders a user session. Preserve security
  // headers without initializing Auth or competing with page refreshes.
  if (request.nextUrl.pathname === '/manifest.webmanifest' ||
      request.nextUrl.pathname === '/service-worker.js' ||
      !request.cookies.getAll().some(cookie => cookie.name.startsWith('sb-'))) {
    return NextResponse.next({ request, headers })
  }
  const config = getOptionalSupabaseConfig()
  if (!config) return NextResponse.next({ request, headers })

  // Supabase sends cache directives only on the first write. Preserve them
  // and all cookie chunks if a refresh triggers more than one setAll call.
  const writes = new NextResponse()
  const supabase = createServerClient(config.url, config.publishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll()
      },
      setAll(cookiesToSet, cacheHeaders) {
        for (const { name, value, options } of cookiesToSet) {
          request.cookies.set(name, value)
          writes.cookies.set(name, value, options)
        }
        for (const [name, value] of Object.entries(cacheHeaders)) {
          headers.set(name, value)
        }
      },
    },
  })

  await supabase.auth.getClaims()
  const response = NextResponse.next({ request, headers })
  for (const cookie of writes.cookies.getAll()) response.cookies.set(cookie)
  return response
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
