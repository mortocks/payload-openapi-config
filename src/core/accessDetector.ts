export type AccessFn = (args: Record<string, unknown>) => unknown

/**
 * Determines whether a Payload access function permits unauthenticated access.
 *
 * Calls `accessFn` with a `Proxy`-based fake `AccessArgs` object that throws
 * when `req` is accessed. If the function throws (because it reads `req`) or
 * returns anything other than `true`, the operation is treated as protected.
 * Only an unconditional `return true` (sync or async) is considered public.
 */
export async function isPublic(accessFn: AccessFn): Promise<boolean> {
  const fakeArgs = new Proxy<Record<string, unknown>>(
    {},
    {
      get(_target, prop) {
        if (prop === 'req') throw new Error('req accessed')
        return undefined
      },
    },
  )
  try {
    const result = await accessFn(fakeArgs)
    return result === true
  } catch {
    return false
  }
}
