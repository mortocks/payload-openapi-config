import type { HttpMethod } from './types.js'

// All filter helpers return EndpointFilter values. The concrete type is
// tightened in task 04; these stubs satisfy the public export surface.

export function readOnly(): unknown {
  return { type: 'readonly' } as const
}

export function publicOnly(): unknown {
  return { type: 'public' } as const
}

export function endpoints(...names: string[]): unknown {
  return { type: 'include', names } as const
}

export function excludingEndpoints(...names: string[]): unknown {
  return { type: 'exclude', names } as const
}

export function operations(methods: HttpMethod[]): unknown {
  return { type: 'methods', methods } as const
}
