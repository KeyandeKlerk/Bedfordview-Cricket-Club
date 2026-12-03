import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { buildCsp, cspHeaderName, newNonce } from '@/lib/security/csp'
import { sentryDsn, sentryIngestOrigin } from '@/lib/observability/sentry'

// Routes that require a valid session
const PROTECTED_PREFIXES = [
  '/admin',
  '/dashboard',
  '/availability',
  '/selection',
  '/notifications',
  '/claim-profile',
  '/admin/mfa', // already covered by /admin; listed explicitly so it stays protected if /admin is ever narrowed
]

export async function proxy(request: NextRequest) {
  // Server layouts read the requested path (they cannot see it otherwise) to build /admin/mfa?next=…
  request.headers.set('x-pathname', request.nextUrl.pathname + request.nextUrl.search)
  // Per-request CSP nonce (P2-14): Next.js reads it from the request header and applies it to its scripts.
  const cspName = cspHeaderName()
  const csp = buildCsp({
    nonce: newNonce(),
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
    dev: process.env.NODE_ENV === 'development',
    sentryOrigin: sentryIngestOrigin(sentryDsn()),
  })
  request.headers.set(cspName, csp)
  let response = NextResponse.next({ request: { headers: request.headers } })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          response = NextResponse.next({ request })
          // Use Supabase's own cookie options — do NOT force httpOnly here.
          // Auth cookies must be JS-readable so the browser Supabase client
          // can pick up the refreshed session via document.cookie.
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  // Refreshes the session if expired and writes updated cookies to the response.
  // If both access and refresh tokens are expired, user is null.
  const { data: { user } } = await supabase.auth.getUser()

  const path = request.nextUrl.pathname
  const isProtected = PROTECTED_PREFIXES.some(p => path === p || path.startsWith(p + '/'))

  if (!user && isProtected) {
    const loginUrl = new URL('/login', request.url)
    loginUrl.searchParams.set('next', path + request.nextUrl.search)
    return NextResponse.redirect(loginUrl)
  }

  response.headers.set(cspName, csp)
  return response
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon\\.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff2?|ttf)$).*)',
  ],
}
