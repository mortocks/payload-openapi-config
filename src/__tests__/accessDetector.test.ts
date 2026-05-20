import { describe, it, expect } from 'vitest'
import { isPublic } from '../core/accessDetector.js'

describe('isPublic', () => {
  it('returns true for an access function that unconditionally returns true', async () => {
    expect(await isPublic(() => true)).toBe(true)
  })

  it('returns false for an access function that reads req.user', async () => {
    expect(await isPublic((args: any) => args.req.user !== null)).toBe(false)
  })

  it('returns false for an access function that reads req', async () => {
    expect(await isPublic((args: any) => !!args.req)).toBe(false)
  })

  it('returns false for an access function that throws', async () => {
    expect(
      await isPublic(() => {
        throw new Error('denied')
      }),
    ).toBe(false)
  })

  it('returns false for an access function that returns a query constraint object', async () => {
    expect(await isPublic(() => ({ where: { status: { equals: 'published' } } }))).toBe(false)
  })

  it('returns false for an access function that returns false', async () => {
    expect(await isPublic(() => false)).toBe(false)
  })

  it('handles async access functions that return true', async () => {
    expect(await isPublic(async () => true)).toBe(true)
  })

  it('handles async access functions that read req', async () => {
    expect(await isPublic(async (args: any) => args.req.user !== null)).toBe(false)
  })

  it('handles async access functions that throw', async () => {
    expect(
      await isPublic(async () => {
        throw new Error('denied')
      }),
    ).toBe(false)
  })
})
