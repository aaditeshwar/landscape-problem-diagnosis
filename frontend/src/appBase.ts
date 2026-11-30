/** Vite `base` (e.g. `/` or `/core-insights/`). */
export const APP_BASE = import.meta.env.BASE_URL

/** In-app routes that may appear in persisted eval/log URLs from another host or base. */
const STORED_APP_ROUTE_PREFIXES = [
  '/feedback',
  '/diagnose',
  '/review',
  '/revise-cards',
  '/triaging',
  '/logs',
  '/variables',
  '/dashboard',
  '/signals',
] as const

function viteBasePath(): string {
  return APP_BASE.replace(/\/$/, '')
}

/** Strip Vite deploy base from a pathname (e.g. `/core-insights/feedback` → `/feedback`). */
export function stripDeployBaseFromPathname(pathname: string): string {
  const base = viteBasePath()
  if (!base) return pathname || '/'
  if (pathname === base) return '/'
  if (pathname.startsWith(`${base}/`)) return pathname.slice(base.length) || '/'
  return pathname || '/'
}

/**
 * If `url` targets an in-app route, return router-relative path + search + hash; else null.
 */
export function extractAppRoutePath(url: string): string | null {
  const trimmed = (url ?? '').trim()
  if (!trimmed) return null

  let pathPart = trimmed
  let search = ''
  let hash = ''

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed)
      pathPart = parsed.pathname
      search = parsed.search
      hash = parsed.hash
    } catch {
      return null
    }
  } else {
    const hashIdx = trimmed.indexOf('#')
    const withoutHash = hashIdx >= 0 ? trimmed.slice(0, hashIdx) : trimmed
    hash = hashIdx >= 0 ? trimmed.slice(hashIdx) : ''
    const qIdx = withoutHash.indexOf('?')
    if (qIdx >= 0) {
      search = withoutHash.slice(qIdx)
      pathPart = withoutHash.slice(0, qIdx)
    } else {
      pathPart = withoutHash
    }
    if (!pathPart.startsWith('/')) return null
  }

  const stripped = stripDeployBaseFromPathname(pathPart)
  const normalized = stripped.replace(/\/$/, '') || '/'
  const matched = STORED_APP_ROUTE_PREFIXES.some(
    (prefix) => normalized === prefix || normalized.startsWith(`${prefix}/`),
  )
  if (!matched) return null
  return `${normalized}${search}${hash}`
}

/** Whether a persisted absolute URL should be rewritten to the current deployment. */
export function shouldRewriteStoredAppUrl(url: string): boolean {
  const route = extractAppRoutePath(url)
  if (!route) return false
  if (!/^https?:\/\//i.test(url)) return true
  try {
    const parsed = new URL(url)
    if (parsed.origin === window.location.origin) return true
    return parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1'
  } catch {
    return false
  }
}

/**
 * Rewrite URLs persisted with another host/base (e.g. `http://localhost:5173/feedback?…`)
 * to the current deployment (`VITE_BASE_PATH` + current origin when used as `href`).
 */
export function rewriteStoredAppUrl(url: string): string {
  const trimmed = (url ?? '').trim()
  if (!trimmed || !shouldRewriteStoredAppUrl(trimmed)) return trimmed
  const route = extractAppRoutePath(trimmed)
  if (!route) return trimmed
  return appHref(route)
}

/** BrowserRouter basename without trailing slash. */
export function routerBasename(): string | undefined {
  const trimmed = APP_BASE.replace(/\/$/, '')
  return trimmed || undefined
}

/** Prefix an app-root path (`/api/...`, `/feedback`) with the Vite base. */
export function appUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path

  let pathPart = path
  let hash = ''
  const hashIdx = path.indexOf('#')
  if (hashIdx >= 0) {
    pathPart = path.slice(0, hashIdx)
    hash = path.slice(hashIdx)
  }

  const normalized = pathPart.startsWith('/') ? pathPart : `/${pathPart}`
  const base = APP_BASE.endsWith('/') ? APP_BASE.slice(0, -1) : APP_BASE
  if (!base) return `${normalized}${hash}`
  return `${base}${normalized}${hash}`
}

/**
 * Router-relative path for `<Link to={...}>` / `navigate()` (basename applied by React Router).
 * Same as passing a root-absolute path when `base` is `/`.
 */
export function appPath(path: string): string {
  if (/^https?:\/\//i.test(path)) {
    try {
      const url = new URL(path)
      return `${url.pathname}${url.search}${url.hash}`
    } catch {
      return path
    }
  }
  return path.startsWith('/') ? path : `/${path}`
}

/** Absolute href for raw `<a href>` (includes Vite base). */
export function appHref(path: string): string {
  return appUrl(appPath(path))
}
