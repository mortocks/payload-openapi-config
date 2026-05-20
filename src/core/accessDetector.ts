type AccessFn = (args: unknown) => unknown

export async function isPublic(accessFn: AccessFn): Promise<boolean> {
  const fakeArgs = new Proxy({} as Record<string, unknown>, {
    get(_target, prop) {
      if (prop === 'req') throw new Error('req accessed')
      return undefined
    },
  })
  try {
    const result = await accessFn(fakeArgs)
    return result === true
  } catch {
    return false
  }
}
