import { describe, it, expect, beforeAll } from 'vitest'
import { buildConfig } from 'payload'
import { sqliteAdapter } from '@payloadcms/db-sqlite'
import { withSpec } from '../wrappers/withSpec.js'
import { withGlobalSpec } from '../wrappers/withGlobalSpec.js'
import { readOnly, endpoints as endpointFilter, excludingEndpoints } from '../filters.js'
import { generateSpec } from '../spec/specGenerator.js'
import * as specCache from '../core/cache.js'
import payloadOpenAPIConfig from '../index.js'

// ── Helpers ────────────────────────────────────────────────────────────────

async function makePayload(config: Parameters<typeof buildConfig>[0]) {
  const sanitized = await buildConfig(config)
  const collections = Object.fromEntries(sanitized.collections.map((c) => [c.slug, { config: c }]))
  return { collections, config: sanitized } as any
}

function makeConfig(overrides: Record<string, unknown> = {}) {
  return {
    secret: 'test-secret-do-not-use-in-prod',
    db: sqliteAdapter({ client: { url: ':memory:' } }),
    ...overrides,
  }
}

function getPluginEndpoints(options?: Parameters<typeof payloadOpenAPIConfig>[0]): string[] {
  const plugin = payloadOpenAPIConfig(options)
  const result = plugin(makeConfig({ collections: [], globals: [] }))
  return ((result as any).endpoints ?? []).map((e: any) => e.path)
}

// ── Shared Payload instance ────────────────────────────────────────────────

let payload: Awaited<ReturnType<typeof makePayload>>

beforeAll(async () => {
  payload = await makePayload(
    makeConfig({
      collections: [
        withSpec(
          {
            slug: 'posts',
            fields: [{ name: 'title', type: 'text' }],
            labels: { singular: 'Post', plural: 'Posts' },
            access: {
              read: () => true, // public
              create: () => true, // public
              update: (args: any) => !!args.req.user, // protected
              delete: (args: any) => !!args.req.user, // protected
            },
          },
          { spec: { list: { summary: 'List all posts' } } },
        ),
        withSpec(
          {
            slug: 'products',
            fields: [
              { name: 'name', type: 'text' },
              { name: 'price', type: 'number' },
            ],
            labels: { singular: 'Product', plural: 'Products' },
          },
          { endpoints: readOnly() },
        ),
        {
          slug: 'internal',
          fields: [{ name: 'data', type: 'text' }],
        },
      ],
      globals: [
        withGlobalSpec(
          {
            slug: 'settings',
            label: 'Settings',
            fields: [{ name: 'siteName', type: 'text' }],
            access: {
              read: () => true,
              update: (args: any) => !!args.req.user,
            },
          },
          { spec: { find: { summary: 'Fetch site settings' } } },
        ),
        {
          slug: 'private-global',
          fields: [],
        },
      ],
    }),
  )
}, 30_000)

// ── Opted-in vs opted-out ──────────────────────────────────────────────────

describe('opt-in filtering', () => {
  it('opted-in collection appears in paths', async () => {
    const spec = await generateSpec(payload, {})
    expect(spec.paths).toHaveProperty('/api/posts')
  })

  it('collection without withSpec does not appear in paths', async () => {
    const spec = await generateSpec(payload, {})
    const pathKeys = Object.keys(spec.paths ?? {})
    expect(pathKeys.every((p) => !p.includes('/internal'))).toBe(true)
  })

  it('opted-in global appears in paths', async () => {
    const spec = await generateSpec(payload, {})
    expect(spec.paths).toHaveProperty('/api/globals/settings')
  })

  it('global without withGlobalSpec does not appear in paths', async () => {
    const spec = await generateSpec(payload, {})
    const pathKeys = Object.keys(spec.paths ?? {})
    expect(pathKeys.every((p) => !p.includes('/private-global'))).toBe(true)
  })
})

// ── Endpoint filter ────────────────────────────────────────────────────────

describe('endpoint filter', () => {
  it('readOnly() collection includes only list and findById', async () => {
    const spec = await generateSpec(payload, {})
    const productCollPath = spec.paths?.['/api/products']
    const productItemPath = spec.paths?.['/api/products/{id}']
    expect(productCollPath?.get).toBeDefined() // list
    expect(productCollPath?.post).toBeUndefined() // create excluded
    expect(productItemPath?.get).toBeDefined() // findById
    expect(productItemPath?.patch).toBeUndefined() // update excluded
    expect(productItemPath?.delete).toBeUndefined() // delete excluded
  })

  it('all endpoints included when no filter provided', async () => {
    const spec = await generateSpec(payload, {})
    const postsCollPath = spec.paths?.['/api/posts']
    const postsItemPath = spec.paths?.['/api/posts/{id}']
    expect(postsCollPath?.get).toBeDefined() // list
    expect(postsCollPath?.post).toBeDefined() // create
    expect(postsItemPath?.get).toBeDefined() // findById
    expect(postsItemPath?.patch).toBeDefined() // update
    expect(postsItemPath?.delete).toBeDefined() // delete
  })
})

// ── Security ───────────────────────────────────────────────────────────────

describe('security scheme', () => {
  it('public read operation has no JWT security', async () => {
    const spec = await generateSpec(payload, {})
    const listOp = spec.paths?.['/api/posts']?.get
    expect(listOp?.security).toBeUndefined()
  })

  it('protected write operation has JWT security', async () => {
    const spec = await generateSpec(payload, {})
    const updateOp = spec.paths?.['/api/posts/{id}']?.patch
    expect(updateOp?.security).toEqual([{ jwtAuth: [] }])
  })

  it('jwtAuth security scheme is defined in components', async () => {
    const spec = await generateSpec(payload, {})
    expect(spec.components?.securitySchemes?.['jwtAuth']).toMatchObject({
      type: 'http',
      scheme: 'bearer',
    })
  })

  it('public global find has no JWT security', async () => {
    const spec = await generateSpec(payload, {})
    const findOp = spec.paths?.['/api/globals/settings']?.get
    expect(findOp?.security).toBeUndefined()
  })

  it('protected global update has JWT security', async () => {
    const spec = await generateSpec(payload, {})
    const updateOp = spec.paths?.['/api/globals/settings']?.post
    expect(updateOp?.security).toEqual([{ jwtAuth: [] }])
  })

  it('protected operation has 401 response', async () => {
    const spec = await generateSpec(payload, {})
    const updateOp = spec.paths?.['/api/posts/{id}']?.patch
    expect((updateOp?.responses as any)?.['401']).toBeDefined()
    expect((updateOp?.responses as any)?.['401']?.description).toBe('Unauthorized')
  })

  it('public operation has no 401 response', async () => {
    const spec = await generateSpec(payload, {})
    const listOp = spec.paths?.['/api/posts']?.get
    expect((listOp?.responses as any)?.['401']).toBeUndefined()
  })

  it('protected global update has 401 response', async () => {
    const spec = await generateSpec(payload, {})
    const updateOp = spec.paths?.['/api/globals/settings']?.post
    expect((updateOp?.responses as any)?.['401']).toBeDefined()
  })

  it('public global find has no 401 response', async () => {
    const spec = await generateSpec(payload, {})
    const findOp = spec.paths?.['/api/globals/settings']?.get
    expect((findOp?.responses as any)?.['401']).toBeUndefined()
  })
})

// ── Error responses ────────────────────────────────────────────────────────

describe('error responses', () => {
  it('findById has a 404 response', async () => {
    const spec = await generateSpec(payload, {})
    const findOp = spec.paths?.['/api/posts/{id}']?.get
    expect((findOp?.responses as any)?.['404']).toBeDefined()
    expect((findOp?.responses as any)?.['404']?.description).toBe('Not Found')
  })

  it('update has a 404 response', async () => {
    const spec = await generateSpec(payload, {})
    const updateOp = spec.paths?.['/api/posts/{id}']?.patch
    expect((updateOp?.responses as any)?.['404']).toBeDefined()
  })

  it('delete has a 404 response', async () => {
    const spec = await generateSpec(payload, {})
    const deleteOp = spec.paths?.['/api/posts/{id}']?.delete
    expect((deleteOp?.responses as any)?.['404']).toBeDefined()
  })

  it('list does not have a 404 response', async () => {
    const spec = await generateSpec(payload, {})
    const listOp = spec.paths?.['/api/posts']?.get
    expect((listOp?.responses as any)?.['404']).toBeUndefined()
  })

  it('create does not have a 404 response', async () => {
    const spec = await generateSpec(payload, {})
    const createOp = spec.paths?.['/api/posts']?.post
    expect((createOp?.responses as any)?.['404']).toBeUndefined()
  })
})

// ── Spec override (deep merge) ─────────────────────────────────────────────

describe('spec fragment deep merge', () => {
  it('withSpec list summary overrides generated summary', async () => {
    const spec = await generateSpec(payload, {})
    const listOp = spec.paths?.['/api/posts']?.get
    expect(listOp?.summary).toBe('List all posts')
  })

  it('withGlobalSpec find summary overrides generated summary', async () => {
    const spec = await generateSpec(payload, {})
    const findOp = spec.paths?.['/api/globals/settings']?.get
    expect(findOp?.summary).toBe('Fetch site settings')
  })

  it('plugin-level spec fragment is merged into the document', async () => {
    const spec = await generateSpec(payload, {
      spec: { info: { title: 'Custom API', version: '2.0.0' } },
    })
    expect(spec.info.title).toBe('Custom API')
  })

  it('plugin spec servers are injected at root level', async () => {
    const spec = await generateSpec(payload, {
      spec: { servers: [{ url: 'https://api.example.com' }] },
    })
    expect(spec.servers).toEqual([{ url: 'https://api.example.com' }])
  })
})

// ── $ref resolution ────────────────────────────────────────────────────────

describe('$ref resolution', () => {
  it('no #/definitions/ refs appear in the final spec', async () => {
    const spec = await generateSpec(payload, {})
    const json = JSON.stringify(spec)
    expect(json).not.toContain('#/definitions/')
  })

  it('component schemas use #/components/schemas/ refs', async () => {
    const spec = await generateSpec(payload, {})
    const listSchema =
      spec.paths?.['/api/posts']?.get?.responses?.['200']?.content?.['application/json']?.schema
    const docsItems = listSchema?.properties?.docs?.items
    expect(docsItems?.$ref).toMatch(/^#\/components\/schemas\//)
  })
})

// ── Component schemas ──────────────────────────────────────────────────────

describe('component schemas', () => {
  it('document schema is registered in components', async () => {
    const spec = await generateSpec(payload, {})
    expect(spec.components?.schemas?.['postsDocument']).toBeDefined()
  })

  it('create body schema is registered in components', async () => {
    const spec = await generateSpec(payload, {})
    expect(spec.components?.schemas?.['postsCreateBody']).toBeDefined()
  })

  it('global document schema is registered in components', async () => {
    const spec = await generateSpec(payload, {})
    expect(spec.components?.schemas?.['settingsGlobalDocument']).toBeDefined()
  })

  it('readOnly collection omits create and update body schemas from components', async () => {
    const spec = await generateSpec(payload, {})
    // products uses readOnly() — create/update operations excluded, so body schemas should not exist
    expect(spec.components?.schemas?.['productsCreateBody']).toBeUndefined()
    expect(spec.components?.schemas?.['productsUpdateBody']).toBeUndefined()
    // but the document schema is always registered
    expect(spec.components?.schemas?.['productsDocument']).toBeDefined()
  })
})

// ── OpenAPI document structure ─────────────────────────────────────────────

describe('document structure', () => {
  it('openapi version is 3.1.0', async () => {
    const spec = await generateSpec(payload, {})
    expect(spec.openapi).toBe('3.1.0')
  })

  it('info is taken from plugin options', async () => {
    const spec = await generateSpec(payload, {
      info: { title: 'My API', version: '1.0.0' },
    })
    expect(spec.info).toEqual({ title: 'My API', version: '1.0.0' })
  })

  it('falls back to default info when not provided', async () => {
    const spec = await generateSpec(payload, {})
    expect(spec.info).toBeDefined()
    expect(spec.info.title).toBeTruthy()
  })
})

// ── Cache ──────────────────────────────────────────────────────────────────

describe('cache', () => {
  it('generateSpec result can be cached and returned on second call', async () => {
    specCache.invalidate()
    let callCount = 0
    const countingPayload = {
      ...payload,
      collections: new Proxy(payload.collections, {
        ownKeys(target: object) {
          callCount++
          return Reflect.ownKeys(target)
        },
      }),
    }
    const spec1 = await generateSpec(countingPayload, {})
    const countAfterFirst = callCount
    specCache.set(spec1)
    const cached = specCache.get()
    expect(cached).toBe(spec1)
    expect(callCount).toBe(countAfterFirst)
    specCache.invalidate()
  })

  it('set() is a no-op in development mode', () => {
    const orig = process.env['NODE_ENV']
    specCache.invalidate()
    process.env['NODE_ENV'] = 'development'
    specCache.set({} as any)
    expect(specCache.get()).toBeNull()
    process.env['NODE_ENV'] = orig
  })
})

// ── Plugin factory ─────────────────────────────────────────────────────────

describe('plugin factory', () => {
  it('enabled: false means endpoint is not registered', () => {
    expect(getPluginEndpoints({ enabled: false })).not.toContain('/openapi.json')
  })

  it('default spec endpoint /openapi.json is registered', () => {
    expect(getPluginEndpoints()).toContain('/openapi.json')
  })

  it('custom specEndpoint is registered', () => {
    expect(getPluginEndpoints({ specEndpoint: '/api-docs.json' })).toContain('/api-docs.json')
  })
})

// ── Async endpoint filter ──────────────────────────────────────────────────

describe('async endpoint filter', () => {
  it('custom async filter excludes specified operations', async () => {
    const filteredPayload = await makePayload(
      makeConfig({
        collections: [
          withSpec(
            { slug: 'articles', fields: [{ name: 'body', type: 'text' }] },
            { endpoints: endpointFilter('list') },
          ),
        ],
        globals: [],
      }),
    )
    const spec = await generateSpec(filteredPayload, {})
    const collPath = spec.paths?.['/api/articles']
    const itemPath = spec.paths?.['/api/articles/{id}']
    expect(collPath?.get).toBeDefined() // list is included
    expect(collPath?.post).toBeUndefined() // create excluded
    expect(itemPath).toBeUndefined() // no item-path ops
  })
})

// ── Auth collection endpoints ──────────────────────────────────────────────

let authPayload: Awaited<ReturnType<typeof makePayload>>

beforeAll(async () => {
  authPayload = await makePayload(
    makeConfig({
      collections: [
        withSpec({
          slug: 'users',
          auth: true,
          fields: [{ name: 'name', type: 'text' }],
          labels: { singular: 'User', plural: 'Users' },
        }),
        withSpec({
          slug: 'comments',
          fields: [{ name: 'body', type: 'text' }],
        }),
      ],
      globals: [],
    }),
  )
}, 30_000)

describe('auth collection — default (no filter)', () => {
  it('all six auth endpoints appear in paths', async () => {
    const spec = await generateSpec(authPayload, {})
    expect(spec.paths).toHaveProperty('/api/users/login')
    expect(spec.paths).toHaveProperty('/api/users/logout')
    expect(spec.paths).toHaveProperty('/api/users/me')
    expect(spec.paths).toHaveProperty('/api/users/refresh-token')
    expect(spec.paths).toHaveProperty('/api/users/forgot-password')
    expect(spec.paths).toHaveProperty('/api/users/reset-password')
  })

  it('standard CRUD paths also appear alongside auth endpoints', async () => {
    const spec = await generateSpec(authPayload, {})
    expect(spec.paths).toHaveProperty('/api/users')
    expect(spec.paths).toHaveProperty('/api/users/{id}')
  })

  it('login uses POST', async () => {
    const spec = await generateSpec(authPayload, {})
    expect(spec.paths?.['/api/users/login']?.post).toBeDefined()
  })

  it('me uses GET', async () => {
    const spec = await generateSpec(authPayload, {})
    expect(spec.paths?.['/api/users/me']?.get).toBeDefined()
  })

  it('login has no JWT security requirement', async () => {
    const spec = await generateSpec(authPayload, {})
    const loginOp = spec.paths?.['/api/users/login']?.post
    expect(loginOp?.security).toBeUndefined()
  })

  it('me has JWT security requirement', async () => {
    const spec = await generateSpec(authPayload, {})
    const meOp = spec.paths?.['/api/users/me']?.get
    expect(meOp?.security).toEqual([{ jwtAuth: [] }])
  })

  it('logout has JWT security requirement', async () => {
    const spec = await generateSpec(authPayload, {})
    const logoutOp = spec.paths?.['/api/users/logout']?.post
    expect(logoutOp?.security).toEqual([{ jwtAuth: [] }])
  })

  it('forgot-password has no JWT security requirement', async () => {
    const spec = await generateSpec(authPayload, {})
    const op = spec.paths?.['/api/users/forgot-password']?.post
    expect(op?.security).toBeUndefined()
  })

  it('reset-password has no JWT security requirement', async () => {
    const spec = await generateSpec(authPayload, {})
    const op = spec.paths?.['/api/users/reset-password']?.post
    expect(op?.security).toBeUndefined()
  })

  it('login response references the document schema', async () => {
    const spec = await generateSpec(authPayload, {})
    const loginOp = spec.paths?.['/api/users/login']?.post
    const userRef = (loginOp?.responses?.['200'] as any)?.content?.['application/json']?.schema
      ?.properties?.user?.$ref
    expect(userRef).toBe('#/components/schemas/usersDocument')
  })

  it('me response references the document schema', async () => {
    const spec = await generateSpec(authPayload, {})
    const meOp = spec.paths?.['/api/users/me']?.get
    const userRef = (meOp?.responses?.['200'] as any)?.content?.['application/json']?.schema
      ?.properties?.user?.$ref
    expect(userRef).toBe('#/components/schemas/usersDocument')
  })

  it('refresh-token response uses refreshedToken key', async () => {
    const spec = await generateSpec(authPayload, {})
    const op = spec.paths?.['/api/users/refresh-token']?.post
    const props = (op?.responses?.['200'] as any)?.content?.['application/json']?.schema?.properties
    expect(props?.refreshedToken).toBeDefined()
    expect(props?.token).toBeUndefined()
  })
})

describe('auth collection — non-auth collection has no auth endpoints', () => {
  it('comments collection has no auth endpoints', async () => {
    const spec = await generateSpec(authPayload, {})
    const pathKeys = Object.keys(spec.paths ?? {})
    expect(pathKeys.every((p) => !p.startsWith('/api/comments/login'))).toBe(true)
    expect(pathKeys.every((p) => !p.startsWith('/api/comments/me'))).toBe(true)
    expect(pathKeys.every((p) => !p.startsWith('/api/comments/logout'))).toBe(true)
  })
})

describe('auth collection — endpoints() filter', () => {
  it('endpoints(login, me) produces only those two auth paths', async () => {
    const filteredPayload = await makePayload(
      makeConfig({
        collections: [
          withSpec(
            { slug: 'members', auth: true, fields: [] },
            { endpoints: endpointFilter('login', 'me') },
          ),
        ],
        globals: [],
      }),
    )
    const spec = await generateSpec(filteredPayload, {})
    expect(spec.paths).toHaveProperty('/api/members/login')
    expect(spec.paths).toHaveProperty('/api/members/me')
    expect(spec.paths).not.toHaveProperty('/api/members/logout')
    expect(spec.paths).not.toHaveProperty('/api/members/refresh-token')
    expect(spec.paths).not.toHaveProperty('/api/members/forgot-password')
    expect(spec.paths).not.toHaveProperty('/api/members/reset-password')
    expect(spec.paths).not.toHaveProperty('/api/members')
    expect(spec.paths).not.toHaveProperty('/api/members/{id}')
  })
})

describe('auth collection — excludingEndpoints() filter', () => {
  it('excludingEndpoints(forgotPassword, resetPassword) removes those two', async () => {
    const filteredPayload = await makePayload(
      makeConfig({
        collections: [
          withSpec(
            { slug: 'admins', auth: true, fields: [] },
            { endpoints: excludingEndpoints('forgotPassword', 'resetPassword') },
          ),
        ],
        globals: [],
      }),
    )
    const spec = await generateSpec(filteredPayload, {})
    expect(spec.paths).not.toHaveProperty('/api/admins/forgot-password')
    expect(spec.paths).not.toHaveProperty('/api/admins/reset-password')
    expect(spec.paths).toHaveProperty('/api/admins/login')
    expect(spec.paths).toHaveProperty('/api/admins/me')
    expect(spec.paths).toHaveProperty('/api/admins/logout')
    expect(spec.paths).toHaveProperty('/api/admins/refresh-token')
    expect(spec.paths).toHaveProperty('/api/admins')
  })
})

// ── Upload collection endpoints ────────────────────────────────────────────

let uploadPayload: Awaited<ReturnType<typeof makePayload>>

beforeAll(async () => {
  uploadPayload = await makePayload(
    makeConfig({
      collections: [
        withSpec({
          slug: 'media',
          upload: true,
          fields: [],
          labels: { singular: 'Media item', plural: 'Media' },
        }),
        withSpec({
          slug: 'articles',
          fields: [{ name: 'title', type: 'text' }],
        }),
      ],
      globals: [],
    }),
  )
}, 30_000)

describe('upload collection — default (no filter)', () => {
  it('upload endpoint appears on POST /api/media', async () => {
    const spec = await generateSpec(uploadPayload, {})
    const collPath = spec.paths?.['/api/media']
    expect(collPath?.post).toBeDefined()
  })

  it('upload request body uses multipart/form-data', async () => {
    const spec = await generateSpec(uploadPayload, {})
    const postOp = spec.paths?.['/api/media']?.post
    expect((postOp?.requestBody as any)?.content?.['multipart/form-data']).toBeDefined()
    expect((postOp?.requestBody as any)?.content?.['application/json']).toBeUndefined()
  })

  it('upload response includes filename, mimeType, filesize, url fields', async () => {
    const spec = await generateSpec(uploadPayload, {})
    const postOp = spec.paths?.['/api/media']?.post
    const schema = (postOp?.responses?.['201'] as any)?.content?.['application/json']?.schema
    const extraProps = schema?.allOf?.[1]?.properties
    expect(extraProps?.filename).toBeDefined()
    expect(extraProps?.mimeType).toBeDefined()
    expect(extraProps?.filesize).toBeDefined()
    expect(extraProps?.url).toBeDefined()
  })

  it('upload response allOf references the document schema', async () => {
    const spec = await generateSpec(uploadPayload, {})
    const postOp = spec.paths?.['/api/media']?.post
    const ref = (postOp?.responses?.['201'] as any)?.content?.['application/json']?.schema
      ?.allOf?.[0]?.$ref
    expect(ref).toBe('#/components/schemas/mediaDocument')
  })

  it('upload endpoint is absent for a non-upload collection', async () => {
    const spec = await generateSpec(uploadPayload, {})
    const postOp = spec.paths?.['/api/articles']?.post
    expect(postOp?.operationId).toBe('articles_create')
  })
})

describe('upload collection — excludingEndpoints filter', () => {
  it('excludingEndpoints(upload) removes the upload endpoint', async () => {
    const filteredPayload = await makePayload(
      makeConfig({
        collections: [
          withSpec(
            { slug: 'files', upload: true, fields: [] },
            { endpoints: excludingEndpoints('upload') },
          ),
        ],
        globals: [],
      }),
    )
    const spec = await generateSpec(filteredPayload, {})
    const collPath = spec.paths?.['/api/files']
    expect(collPath?.post).toBeUndefined()
  })
})

describe('upload collection — endpoints() filter', () => {
  it('endpoints(upload) includes only the upload endpoint', async () => {
    const filteredPayload = await makePayload(
      makeConfig({
        collections: [
          withSpec(
            { slug: 'images', upload: true, fields: [] },
            { endpoints: endpointFilter('upload') },
          ),
        ],
        globals: [],
      }),
    )
    const spec = await generateSpec(filteredPayload, {})
    const collPath = spec.paths?.['/api/images']
    expect(collPath?.post).toBeDefined()
    expect(collPath?.post?.operationId).toBe('images_upload')
    expect(spec.paths?.['/api/images/{id}']).toBeUndefined()
  })
})
