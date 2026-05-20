import type { OpenAPIV3_1 } from 'openapi-types'

let cached: OpenAPIV3_1.Document | null = null

/**
 * Returns the in-memory cached spec, or `null` when the cache is empty.
 * Always returns `null` in development because {@link set} is a no-op there,
 * so every request regenerates a fresh spec.
 */
export function get(): OpenAPIV3_1.Document | null {
  return cached
}

/** Stores the spec for subsequent requests. No-op in development. */
export function set(spec: OpenAPIV3_1.Document): void {
  if (process.env['NODE_ENV'] === 'development') return
  cached = spec
}

export function invalidate(): void {
  cached = null
}
