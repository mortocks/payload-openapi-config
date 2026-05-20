import type { OpenAPIV3_1 } from 'openapi-types'

let cached: OpenAPIV3_1.Document | null = null

export function get(): OpenAPIV3_1.Document | null {
  if (process.env['NODE_ENV'] === 'development') return null
  return cached
}

export function set(spec: OpenAPIV3_1.Document): void {
  cached = spec
}

export function invalidate(): void {
  cached = null
}
