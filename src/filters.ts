import type { CollectionEndpointName, EndpointFilter, HttpMethod } from './types.js'
import { isPublic, type AccessFn } from './core/accessDetector.js'
import { ALL_CRUD_ENDPOINTS, ALL_AUTH_ENDPOINTS } from './spec/operations.js'

const ENDPOINT_METHOD: Partial<Record<CollectionEndpointName, HttpMethod>> = {
  list: 'GET',
  findById: 'GET',
  create: 'POST',
  update: 'PATCH',
  delete: 'DELETE',
}

/** Exposes only read operations (`list` and `findById`). */
export function readOnly(): EndpointFilter {
  return () => new Set(['list', 'findById'])
}

/**
 * Exposes only endpoints whose Payload access function returns `true` without
 * inspecting `req` — i.e. genuinely unauthenticated-accessible endpoints.
 */
export function publicOnly(): EndpointFilter {
  return async ({ collection }) => {
    // list and findById share the same access function — check it once
    const readPub = collection.access?.read
      ? await isPublic(collection.access.read as AccessFn)
      : false
    const writeChecks = await Promise.all(
      (['create', 'update', 'delete'] as const).map(async (name) => {
        const fn = collection.access?.[name]
        return [name, fn ? await isPublic(fn as AccessFn) : false] as const
      }),
    )
    const result = new Set<CollectionEndpointName>()
    if (readPub) {
      result.add('list')
      result.add('findById')
    }
    for (const [name, pub] of writeChecks) {
      if (pub) result.add(name)
    }
    return result
  }
}

/** Exposes exactly the named endpoints. */
export function endpoints(...names: CollectionEndpointName[]): EndpointFilter {
  const result = new Set(names)
  return () => result
}

/** Exposes all available endpoints except the ones named. */
export function excludingEndpoints(...names: CollectionEndpointName[]): EndpointFilter {
  const excluded = new Set(names)
  return ({ collection }) => {
    // Upload collections replace 'create' (JSON body) with 'upload' (multipart/form-data).
    const crudBase = collection.upload
      ? ALL_CRUD_ENDPOINTS.filter((n) => n !== 'create')
      : ALL_CRUD_ENDPOINTS
    const all: CollectionEndpointName[] = collection.auth
      ? [...crudBase, ...ALL_AUTH_ENDPOINTS]
      : [...crudBase]
    if (collection.upload) all.push('upload')
    return new Set(all.filter((n) => !excluded.has(n)))
  }
}

/**
 * Exposes only CRUD endpoints that map to the given HTTP methods.
 *
 * Note: this helper covers CRUD operations only (`list`, `findById`, `create`,
 * `update`, `delete`). Auth endpoints (`login`, `me`, etc.) and upload endpoints
 * are not included regardless of which methods are specified.
 */
export function operations(methods: HttpMethod[]): EndpointFilter {
  const methodSet = new Set(methods)
  const result = new Set(
    ALL_CRUD_ENDPOINTS.filter((name) => {
      const method = ENDPOINT_METHOD[name]
      return method !== undefined && methodSet.has(method)
    }),
  )
  return () => result
}
