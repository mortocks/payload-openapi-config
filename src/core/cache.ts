import type { OpenAPIV3_1 } from 'openapi-types'

let cached: OpenAPIV3_1.Document | null = null

export function get(): OpenAPIV3_1.Document | null {
  return cached
}

/** No-op in development so every request regenerates a fresh spec. */
export function set(spec: OpenAPIV3_1.Document): void {
  if (process.env['NODE_ENV'] === 'development') return
  cached = spec
}

export function invalidate(): void {
  cached = null
}
