import { describe, it, expect } from 'vitest'
import { withSpec } from '../wrappers/withSpec.js'

const base = { slug: 'posts', fields: [] }

describe('withSpec', () => {
  it('no-config form returns a valid CollectionConfig with empty __openapi', () => {
    const result = withSpec(base)
    expect(result.slug).toBe('posts')
    expect(result.custom?.__openapi).toEqual({})
  })

  it('with-config form stores config in custom.__openapi', () => {
    const result = withSpec(base, {
      spec: { list: { summary: 'List posts' } },
      customEndpoints: [],
    })
    expect(result.custom?.__openapi).toEqual({
      spec: { list: { summary: 'List posts' } },
      customEndpoints: [],
    })
  })

  it('preserves existing custom fields', () => {
    const result = withSpec({ ...base, custom: { foo: 'bar' } })
    expect(result.custom?.foo).toBe('bar')
    expect(result.custom?.__openapi).toBeDefined()
  })

  it('custom.__openapi is undefined-safe to read when not set', () => {
    const result = withSpec(base)
    expect(() => result.custom?.__openapi).not.toThrow()
  })
})
