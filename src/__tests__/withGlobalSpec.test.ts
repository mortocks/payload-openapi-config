import { describe, it, expect } from 'vitest'
import { withGlobalSpec } from '../wrappers/withGlobalSpec.js'

const base = { slug: 'settings', fields: [] }

describe('withGlobalSpec', () => {
  it('no-config form returns a valid GlobalConfig with empty __openapi', () => {
    const result = withGlobalSpec(base)
    expect(result.slug).toBe('settings')
    expect(result.custom?.__openapi).toEqual({})
  })

  it('with-config form stores config in custom.__openapi', () => {
    const result = withGlobalSpec(base, {
      spec: { find: { summary: 'Get settings' } },
    })
    expect(result.custom?.__openapi).toEqual({
      spec: { find: { summary: 'Get settings' } },
    })
  })

  it('preserves existing custom fields', () => {
    const result = withGlobalSpec({ ...base, custom: { bar: 'baz' } })
    expect(result.custom?.bar).toBe('baz')
    expect(result.custom?.__openapi).toBeDefined()
  })

  it('custom.__openapi is undefined-safe to read when not set', () => {
    const result = withGlobalSpec(base)
    expect(() => result.custom?.__openapi).not.toThrow()
  })

  it('rejects collection endpoint names in spec at the type level', () => {
    // @ts-expect-error 'list' is not a valid GlobalEndpointName
    withGlobalSpec(base, { spec: { list: {} } })
  })
})
