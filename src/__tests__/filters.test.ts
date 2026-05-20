import { describe, it, expect } from 'vitest'
import { readOnly, publicOnly, endpoints, excludingEndpoints, operations } from '../filters.js'

function makeCollection(access: Record<string, unknown> = {}) {
  return { access }
}

async function apply(filter: (args: any) => any, collection = makeCollection()) {
  return filter({ collection })
}

function expectWriteExcluded(result: any) {
  expect(result.has('create')).toBe(false)
  expect(result.has('update')).toBe(false)
  expect(result.has('delete')).toBe(false)
}

function expectReadPublic(result: any) {
  expect(result.has('list')).toBe(true)
  expect(result.has('findById')).toBe(true)
}

describe('readOnly', () => {
  it('produces only list and findById', async () => {
    const result = await apply(readOnly())
    expect(result).toEqual(new Set(['list', 'findById']))
  })

  it('excludes create, update, and delete', async () => {
    const result = await apply(readOnly())
    expectWriteExcluded(result)
  })
})

describe('publicOnly', () => {
  it('includes endpoints whose access function returns true unconditionally', async () => {
    const collection = makeCollection({
      read: () => true,
      create: () => true,
      update: () => true,
      delete: () => true,
    })
    const result = await apply(publicOnly(), collection)
    expect(result).toEqual(new Set(['list', 'findById', 'create', 'update', 'delete']))
  })

  it('excludes endpoints whose access function reads req', async () => {
    const collection = makeCollection({
      read: (args: any) => args.req.user !== null,
      create: () => true,
      update: (args: any) => !!args.req,
      delete: () => false,
    })
    const result = await apply(publicOnly(), collection)
    expect(result.has('list')).toBe(false)
    expect(result.has('findById')).toBe(false)
    expect(result.has('create')).toBe(true)
    expect(result.has('update')).toBe(false)
    expect(result.has('delete')).toBe(false)
  })

  it('treats missing access function as non-public', async () => {
    const collection = makeCollection({ read: () => true })
    const result = await apply(publicOnly(), collection)
    expectReadPublic(result)
    expectWriteExcluded(result)
  })

  it('list and findById share the read access function — checked once', async () => {
    let callCount = 0
    const collection = makeCollection({
      read: () => {
        callCount++
        return true
      },
    })
    const result = await apply(publicOnly(), collection)
    expectReadPublic(result)
    expect(callCount).toBe(1)
  })

  it('handles async access functions', async () => {
    const collection = makeCollection({
      read: async () => true,
      create: async () => false,
    })
    const result = await apply(publicOnly(), collection)
    expect(result.has('list')).toBe(true)
    expect(result.has('create')).toBe(false)
  })
})

describe('endpoints', () => {
  it('produces exactly the named endpoints', async () => {
    const result = await apply(endpoints('list', 'create'))
    expect(result).toEqual(new Set(['list', 'create']))
  })

  it('single endpoint', async () => {
    const result = await apply(endpoints('findById'))
    expect(result).toEqual(new Set(['findById']))
  })

  it('all endpoints', async () => {
    const result = await apply(endpoints('list', 'findById', 'create', 'update', 'delete'))
    expect(result).toEqual(new Set(['list', 'findById', 'create', 'update', 'delete']))
  })
})

describe('excludingEndpoints', () => {
  it('produces all standard operations except the excluded ones', async () => {
    const result = await apply(excludingEndpoints('delete'))
    expect(result).toEqual(new Set(['list', 'findById', 'create', 'update']))
  })

  it('excludes multiple endpoints', async () => {
    const result = await apply(excludingEndpoints('create', 'update', 'delete'))
    expect(result).toEqual(new Set(['list', 'findById']))
  })

  it('excluding nothing returns all endpoints', async () => {
    const result = await apply(excludingEndpoints())
    expect(result).toEqual(new Set(['list', 'findById', 'create', 'update', 'delete']))
  })
})

describe('operations', () => {
  it('produces only GET operations', async () => {
    const result = await apply(operations(['GET']))
    expect(result).toEqual(new Set(['list', 'findById']))
  })

  it('produces only POST operations', async () => {
    const result = await apply(operations(['POST']))
    expect(result).toEqual(new Set(['create']))
  })

  it('produces only PATCH operations', async () => {
    const result = await apply(operations(['PATCH']))
    expect(result).toEqual(new Set(['update']))
  })

  it('produces only DELETE operations', async () => {
    const result = await apply(operations(['DELETE']))
    expect(result).toEqual(new Set(['delete']))
  })

  it('accepts multiple methods', async () => {
    const result = await apply(operations(['GET', 'POST']))
    expect(result).toEqual(new Set(['list', 'findById', 'create']))
  })

  it('empty methods array produces empty set', async () => {
    const result = await apply(operations([]))
    expect(result).toEqual(new Set())
  })
})

describe('excludingEndpoints (auth collection)', () => {
  function makeAuthCollection() {
    return { access: {}, auth: {} }
  }

  it('includes all CRUD + auth endpoints when nothing excluded', async () => {
    const result = await excludingEndpoints()({ collection: makeAuthCollection() as any })
    expect(result).toEqual(
      new Set([
        'list',
        'findById',
        'create',
        'update',
        'delete',
        'login',
        'logout',
        'me',
        'refreshToken',
        'forgotPassword',
        'resetPassword',
      ]),
    )
  })

  it('excludes specified auth endpoint names', async () => {
    const result = await excludingEndpoints(
      'forgotPassword',
      'resetPassword',
    )({ collection: makeAuthCollection() as any })
    expect(result.has('forgotPassword')).toBe(false)
    expect(result.has('resetPassword')).toBe(false)
    expect(result.has('login')).toBe(true)
    expect(result.has('me')).toBe(true)
  })

  it('CRUD-only collection excludes auth names from the base set', async () => {
    const result = await excludingEndpoints('forgotPassword')({
      collection: makeCollection() as any,
    })
    expect(result).toEqual(new Set(['list', 'findById', 'create', 'update', 'delete']))
  })
})

describe('endpoints (auth names)', () => {
  it('accepts auth endpoint names', async () => {
    const result = await apply(endpoints('login', 'me'))
    expect(result).toEqual(new Set(['login', 'me']))
  })

  it('mixes CRUD and auth names', async () => {
    const result = await apply(endpoints('list', 'login', 'me'))
    expect(result).toEqual(new Set(['list', 'login', 'me']))
  })
})

describe('excludingEndpoints (upload collection)', () => {
  function makeUploadCollection() {
    return { access: {}, upload: {} }
  }

  it('includes upload endpoint in the base set for upload collections', async () => {
    const result = await excludingEndpoints()({ collection: makeUploadCollection() as any })
    expect(result.has('upload')).toBe(true)
  })

  it('excludingEndpoints(upload) removes upload from an upload collection', async () => {
    const result = await excludingEndpoints('upload')({ collection: makeUploadCollection() as any })
    expect(result.has('upload')).toBe(false)
    expect(result.has('list')).toBe(true)
  })

  it('upload endpoint is not in base set for non-upload collections', async () => {
    const result = await excludingEndpoints()({ collection: makeCollection() as any })
    expect(result.has('upload')).toBe(false)
  })
})

describe('EndpointFilter type compatibility', () => {
  it('raw function form is accepted as EndpointFilter', async () => {
    const custom = () => new Set(['list'] as const)
    const result = await apply(custom)
    expect(result).toEqual(new Set(['list']))
  })

  it('async raw function form is accepted as EndpointFilter', async () => {
    const custom = async () => new Set(['create', 'update'] as const)
    const result = await apply(custom)
    expect(result).toEqual(new Set(['create', 'update']))
  })

  it('raw function receives the collection argument', async () => {
    const collection = makeCollection({ read: () => true })
    let received: unknown
    const custom = ({ collection: c }: any) => {
      received = c
      return new Set(['list'] as const)
    }
    await apply(custom, collection)
    expect(received).toBe(collection)
  })
})
