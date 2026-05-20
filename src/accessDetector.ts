// Determines whether a Payload access function permits unauthenticated access.
// Uses a Proxy-based AccessArgs where touching req throws — that throw means "requires auth".
// Full implementation in task 03.

type AccessFn = (args: unknown) => unknown

export async function isPublic(_accessFn: AccessFn): Promise<boolean> {
  throw new Error('Not implemented — task 03')
}
