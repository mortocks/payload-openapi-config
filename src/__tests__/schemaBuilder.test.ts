import { describe, it, expect } from 'vitest'
import {
  buildCollectionSchemas,
  buildGlobalSchemas,
  resolveLabel,
  prepareFields,
} from '../spec/schemaBuilder.js'

// ── Minimal fake config ────────────────────────────────────────────────────

function makeConfig(collections: { slug: string }[] = []) {
  return {
    collections: collections.map((c) => ({ slug: c.slug, fields: [] })),
    globals: [],
    blocks: [],
  } as any
}

// ── Field helpers ──────────────────────────────────────────────────────────

function textField(name: string, required = false) {
  return { type: 'text', name, required }
}

function numberField(name: string, required = false) {
  return { type: 'number', name, required }
}

function dateField(name: string) {
  return { type: 'date', name }
}

function checkboxField(name: string) {
  return { type: 'checkbox', name }
}

function selectField(name: string) {
  return {
    type: 'select',
    name,
    options: [
      { label: 'Draft', value: 'draft' },
      { label: 'Published', value: 'published' },
    ],
  }
}

function relationshipField(name: string, relationTo: string, hasMany = false) {
  return {
    type: 'relationship',
    name,
    relationTo,
    hasMany,
  }
}

function hiddenField(name: string) {
  return { type: 'text', name, hidden: true }
}

function adminHiddenField(name: string) {
  return {
    type: 'date',
    name,
    admin: { hidden: true },
  }
}

function makeCollection(slug: string, flattenedFields: any[]) {
  return {
    slug,
    fields: [],
    flattenedFields,
    timestamps: false,
    auth: false,
    labels: { singular: slug, plural: `${slug}s` },
  } as any
}

function makeGlobal(slug: string, flattenedFields: any[]) {
  return {
    slug,
    fields: [],
    flattenedFields,
    label: slug,
  } as any
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe('resolveLabel', () => {
  it('returns string label directly', () => {
    expect(resolveLabel('Posts', 'posts')).toBe('Posts')
  })

  it('falls back to slug for function labels', () => {
    expect(resolveLabel(() => 'dynamic', 'posts')).toBe('posts')
  })

  it('uses en key from i18n map', () => {
    expect(resolveLabel({ en: 'Articles', fr: 'Articles FR' }, 'articles')).toBe('Articles')
  })

  it('falls back to slug when en key is missing', () => {
    expect(resolveLabel({ fr: 'Articles FR' }, 'articles')).toBe('articles')
  })

  it('falls back to slug when label is undefined', () => {
    expect(resolveLabel(undefined, 'posts')).toBe('posts')
  })
})

describe('prepareFields', () => {
  it('strips interfaceName from fields', () => {
    const field = {
      type: 'select',
      name: 'status',
      options: [],
      interfaceName: 'PostStatus',
    }
    const result = prepareFields([field as any])
    expect((result[0] as any)['interfaceName']).toBeUndefined()
  })

  it('filters out fields with hidden: true', () => {
    const fields = [textField('title'), hiddenField('_internal')]
    const result = prepareFields(fields as any)
    expect(result).toHaveLength(1)
    expect((result[0] as any)['name']).toBe('title')
  })

  it('does not filter fields with admin.hidden (only top-level hidden)', () => {
    const fields = [textField('title'), adminHiddenField('createdAt')]
    const result = prepareFields(fields as any)
    expect(result).toHaveLength(2)
  })
})

describe('buildCollectionSchemas — document schema', () => {
  it('generates a document schema with basic field types', () => {
    const col = makeCollection('posts', [
      textField('title', true),
      numberField('views'),
      dateField('publishedAt'),
      checkboxField('featured'),
      selectField('status'),
    ])
    const { document } = buildCollectionSchemas(col, makeConfig())
    expect(document).toMatchObject({
      type: 'object',
      properties: expect.objectContaining({
        title: expect.objectContaining({ type: expect.anything() }),
        views: expect.objectContaining({ type: expect.anything() }),
        publishedAt: expect.objectContaining({ type: expect.anything() }),
        featured: expect.objectContaining({ type: expect.anything() }),
        status: expect.objectContaining({ type: expect.anything() }),
      }),
    })
  })

  it('filters hidden fields from document schema', () => {
    const col = makeCollection('posts', [
      textField('title'),
      hiddenField('_secret'),
    ])
    const { document } = buildCollectionSchemas(col, makeConfig())
    expect((document.properties ?? {})['_secret']).toBeUndefined()
    expect((document.properties ?? {})['title']).toBeDefined()
  })
})

describe('buildCollectionSchemas — POST body', () => {
  it('excludes id from POST body', () => {
    const col = makeCollection('posts', [
      { type: 'text', name: 'id', required: true },
      textField('title'),
    ])
    const { postBody } = buildCollectionSchemas(col, makeConfig())
    expect((postBody.properties ?? {})['id']).toBeUndefined()
    expect((postBody.properties ?? {})['title']).toBeDefined()
  })

  it('excludes createdAt and updatedAt from POST body', () => {
    const col = makeCollection('posts', [
      textField('title'),
      { type: 'date', name: 'createdAt', admin: { hidden: true } },
      { type: 'date', name: 'updatedAt', admin: { hidden: true } },
    ])
    const { postBody } = buildCollectionSchemas(col, makeConfig())
    expect((postBody.properties ?? {})['createdAt']).toBeUndefined()
    expect((postBody.properties ?? {})['updatedAt']).toBeUndefined()
    expect((postBody.properties ?? {})['title']).toBeDefined()
  })

  it('excludes hidden fields from POST body', () => {
    const col = makeCollection('posts', [
      textField('title'),
      hiddenField('_internal'),
    ])
    const { postBody } = buildCollectionSchemas(col, makeConfig())
    expect((postBody.properties ?? {})['_internal']).toBeUndefined()
  })

  it('simplifies single relationship to ID string in POST body', () => {
    const col = makeCollection('posts', [
      textField('title'),
      relationshipField('author', 'users'),
    ])
    const { postBody } = buildCollectionSchemas(col, makeConfig())
    const authorProp = (postBody.properties ?? {})['author']
    expect(authorProp).toMatchObject({ type: 'string' })
    expect((authorProp as any)['description']).toMatch(/users/)
  })

  it('simplifies hasMany relationship to array of ID strings in POST body', () => {
    const col = makeCollection('posts', [
      textField('title'),
      relationshipField('tags', 'tags', true),
    ])
    const { postBody } = buildCollectionSchemas(col, makeConfig())
    const tagsProp = (postBody.properties ?? {})['tags']
    expect(tagsProp).toMatchObject({ type: 'array', items: { type: 'string' } })
  })
})

describe('buildCollectionSchemas — PATCH body', () => {
  it('has no required fields in PATCH body', () => {
    const col = makeCollection('posts', [
      textField('title', true),
      textField('body', true),
    ])
    const { patchBody } = buildCollectionSchemas(col, makeConfig())
    expect(patchBody.required).toBeUndefined()
  })

  it('has same properties as POST body', () => {
    const col = makeCollection('posts', [
      textField('title'),
      numberField('views'),
    ])
    const { postBody, patchBody } = buildCollectionSchemas(col, makeConfig())
    expect(Object.keys(patchBody.properties ?? {})).toEqual(Object.keys(postBody.properties ?? {}))
  })
})

describe('buildCollectionSchemas — query filter', () => {
  it('includes correct text operators', () => {
    const col = makeCollection('posts', [textField('title')])
    const { queryFilter } = buildCollectionSchemas(col, makeConfig())
    const ops = (queryFilter.properties ?? {})['title']['properties']
    expect(ops['equals']).toBeDefined()
    expect(ops['not_equals']).toBeDefined()
    expect(ops['like']).toBeDefined()
    expect(ops['contains']).toBeDefined()
    expect(ops['in']).toBeDefined()
    expect(ops['exists']).toBeDefined()
  })

  it('includes comparison operators for number fields', () => {
    const col = makeCollection('posts', [numberField('views')])
    const { queryFilter } = buildCollectionSchemas(col, makeConfig())
    const ops = (queryFilter.properties ?? {})['views']['properties']
    expect(ops['greater_than']).toBeDefined()
    expect(ops['less_than']).toBeDefined()
    expect(ops['greater_than_or_equal']).toBeDefined()
  })

  it('includes comparison operators for date fields', () => {
    const col = makeCollection('posts', [dateField('publishedAt')])
    const { queryFilter } = buildCollectionSchemas(col, makeConfig())
    const ops = (queryFilter.properties ?? {})['publishedAt']['properties']
    expect(ops['greater_than']).toBeDefined()
    expect(ops['less_than']).toBeDefined()
  })

  it('checkbox has only equals, not_equals, exists', () => {
    const col = makeCollection('posts', [checkboxField('featured')])
    const { queryFilter } = buildCollectionSchemas(col, makeConfig())
    const ops = (queryFilter.properties ?? {})['featured']['properties']
    expect(Object.keys(ops)).toEqual(['equals', 'not_equals', 'exists'])
  })

  it('select includes in and not_in operators', () => {
    const col = makeCollection('posts', [selectField('status')])
    const { queryFilter } = buildCollectionSchemas(col, makeConfig())
    const ops = (queryFilter.properties ?? {})['status']['properties']
    expect(ops['in']).toBeDefined()
    expect(ops['not_in']).toBeDefined()
  })

  it('relationship field includes exists operator', () => {
    const col = makeCollection('posts', [relationshipField('author', 'users')])
    const { queryFilter } = buildCollectionSchemas(col, makeConfig())
    const ops = (queryFilter.properties ?? {})['author']['properties']
    expect(ops['exists']).toBeDefined()
    expect(ops['equals']).toBeDefined()
  })

  it('includes and/or logical operators', () => {
    const col = makeCollection('posts', [textField('title')])
    const { queryFilter } = buildCollectionSchemas(col, makeConfig())
    expect((queryFilter.properties ?? {})['and']).toBeDefined()
    expect((queryFilter.properties ?? {})['or']).toBeDefined()
  })
})

describe('buildGlobalSchemas', () => {
  it('generates document and write body schemas', () => {
    const global = makeGlobal('settings', [
      textField('siteName', true),
      textField('tagline'),
    ])
    const { document, writeBody, documentOrNull } = buildGlobalSchemas(global, makeConfig())
    expect(document.type).toBe('object')
    expect(writeBody.type).toBe('object')
    expect((documentOrNull as any).oneOf).toHaveLength(2)
  })

  it('documentOrNull wraps document with null option', () => {
    const global = makeGlobal('settings', [textField('siteName')])
    const { document, documentOrNull } = buildGlobalSchemas(global, makeConfig())
    const oneOf = (documentOrNull as any).oneOf
    expect(oneOf[0]).toBe(document)
    expect(oneOf[1]).toMatchObject({ type: 'null' })
  })

  it('write body excludes createdAt and updatedAt', () => {
    const global = makeGlobal('settings', [
      textField('siteName'),
      { type: 'date', name: 'createdAt' },
      { type: 'date', name: 'updatedAt' },
    ])
    const { writeBody } = buildGlobalSchemas(global, makeConfig())
    expect((writeBody.properties ?? {})['createdAt']).toBeUndefined()
    expect((writeBody.properties ?? {})['updatedAt']).toBeUndefined()
  })

  it('write body simplifies relationship fields to ID strings', () => {
    const global = makeGlobal('settings', [
      textField('siteName'),
      relationshipField('featuredPost', 'posts'),
    ])
    const { writeBody } = buildGlobalSchemas(global, makeConfig())
    expect((writeBody.properties ?? {})['featuredPost']).toMatchObject({ type: 'string' })
  })
})

describe('interfaceName stripping', () => {
  it('strips interfaceName from array fields to prevent $ref generation', () => {
    const arrayField = {
      type: 'array',
      name: 'items',
      fields: [],
      flattenedFields: [textField('label')],
      interfaceName: 'PostItem',
    }
    const result = prepareFields([arrayField as any])
    expect((result[0] as any)['interfaceName']).toBeUndefined()
  })

  it('strips interfaceName from group fields', () => {
    const groupField = {
      type: 'group',
      name: 'meta',
      fields: [],
      flattenedFields: [textField('description')],
      interfaceName: 'PostMeta',
    }
    const result = prepareFields([groupField as any])
    expect((result[0] as any)['interfaceName']).toBeUndefined()
  })

  it('does not produce $ref in document schema when interfaceName is set', () => {
    const col = makeCollection('posts', [
      {
        type: 'select',
        name: 'status',
        options: [{ label: 'Draft', value: 'draft' }],
        interfaceName: 'PostStatus',
      },
    ])
    const { document } = buildCollectionSchemas(col, makeConfig())
    const statusProp = (document.properties ?? {})['status']
    expect(statusProp).not.toHaveProperty('$ref')
    expect(statusProp).not.toMatchObject({ $ref: expect.any(String) })
  })
})
