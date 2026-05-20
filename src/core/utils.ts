/** Recursively merges `override` into `base`, replacing scalars and arrays, merging plain objects. */
export function deepMerge<T extends object>(base: T, override: Partial<T>): T {
  const result = { ...base }
  for (const key of Object.keys(override) as (keyof T)[]) {
    const overrideVal = override[key]
    if (overrideVal === undefined) continue
    const baseVal = result[key]
    if (
      overrideVal !== null &&
      typeof overrideVal === 'object' &&
      !Array.isArray(overrideVal) &&
      baseVal !== null &&
      typeof baseVal === 'object' &&
      !Array.isArray(baseVal)
    ) {
      result[key] = deepMerge(baseVal as object, overrideVal as object) as T[keyof T]
    } else {
      result[key] = overrideVal as T[keyof T]
    }
  }
  return result
}

/** Rewrites Payload JSON Schema `#/definitions/` refs to OpenAPI `#/components/schemas/` refs. */
export function resolveRefs(node: unknown): unknown {
  if (typeof node === 'string') {
    if (node.startsWith('#/definitions/')) {
      return '#/components/schemas/' + node.slice('#/definitions/'.length)
    }
    return node
  }
  if (Array.isArray(node)) return node.map(resolveRefs)
  if (node !== null && typeof node === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(node)) {
      out[k] = resolveRefs(v)
    }
    return out
  }
  return node
}
