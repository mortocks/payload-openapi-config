import type { OpenAPIV3_1 } from 'openapi-types'
import type { PluginOptions, CollectionOpenAPIConfig, GlobalOpenAPIConfig } from '../types.js'
import { isPublic } from '../core/accessDetector.js'
import {
  ALL_AUTH_ENDPOINTS,
  ALL_CRUD_ENDPOINTS,
  ALL_GLOBAL_ENDPOINTS,
  buildCreateOp,
  buildDeleteOp,
  buildFindByIdOp,
  buildForgotPasswordOp,
  buildGlobalFindOp,
  buildGlobalUpdateOp,
  buildListOp,
  buildLoginOp,
  buildLogoutOp,
  buildMeOp,
  buildRefreshTokenOp,
  buildResetPasswordOp,
  buildUpdateOp,
  buildUploadOp,
} from './operations.js'
import { buildCollectionSchemas, buildGlobalSchemas, resolveLabel } from './schemaBuilder.js'
import { deepMerge, resolveRefs } from '../core/utils.js'

async function checkPublic(fn: unknown): Promise<boolean> {
  if (typeof fn !== 'function') return false
  return isPublic(fn as (args: unknown) => unknown)
}

export async function generateSpec(
  payload: {
    collections: Record<string, { config: Record<string, unknown> }>
    config: Record<string, unknown>
  },
  options: PluginOptions,
): Promise<OpenAPIV3_1.Document> {
  const config = payload.config as Parameters<typeof buildCollectionSchemas>[1]
  const apiBase = (config as { routes?: { api?: string } }).routes?.api ?? '/api'
  const schemas: Record<string, OpenAPIV3_1.SchemaObject> = {}
  const paths: OpenAPIV3_1.PathsObject = {}

  for (const entry of Object.values(payload.collections)) {
    const col = entry.config as Parameters<typeof buildCollectionSchemas>[0]
    const openapiConfig = col.custom?.['__openapi'] as CollectionOpenAPIConfig | undefined
    if (!openapiConfig) continue

    const crudBase = col.upload
      ? ALL_CRUD_ENDPOINTS.filter((n) => n !== 'create')
      : ALL_CRUD_ENDPOINTS

    const allowed = openapiConfig.endpoints
      ? await openapiConfig.endpoints({ collection: col })
      : new Set([
          ...crudBase,
          ...(col.auth ? ALL_AUTH_ENDPOINTS : []),
          ...(col.upload ? ['upload'] : []),
        ])

    const { document, postBody, patchBody } = buildCollectionSchemas(col, config)
    const label = resolveLabel(col.labels?.singular, col.slug)
    const pluralLabel = resolveLabel(col.labels?.plural, col.slug)

    const slug = col.slug
    const docRef = `${slug}Document`
    const createBodyRef = `${slug}CreateBody`
    const updateBodyRef = `${slug}UpdateBody`

    schemas[docRef] = document
    schemas[createBodyRef] = postBody
    schemas[updateBodyRef] = patchBody

    const collPath = `${apiBase}/${slug}`
    const itemPath = `${apiBase}/${slug}/{id}`
    const collItem: OpenAPIV3_1.PathItemObject = {}
    const itemItem: OpenAPIV3_1.PathItemObject = {}

    // check read once — both list and findById share the same access function
    const readPub = (allowed.has('list') || allowed.has('findById'))
      ? await checkPublic(col.access?.read)
      : false

    if (allowed.has('list')) {
      collItem.get = buildListOp(slug, pluralLabel, docRef, readPub, openapiConfig.spec?.['list'])
    }
    if (allowed.has('create')) {
      const pub = await checkPublic(col.access?.create)
      collItem.post = buildCreateOp(slug, label, pluralLabel, docRef, createBodyRef, pub, openapiConfig.spec?.['create'])
    }
    if (allowed.has('upload') && col.upload) {
      const pub = await checkPublic(col.access?.create)
      collItem.post = buildUploadOp(slug, label, pluralLabel, docRef, pub, openapiConfig.spec?.['upload'])
    }
    if (allowed.has('findById')) {
      itemItem.get = buildFindByIdOp(slug, label, pluralLabel, docRef, readPub, openapiConfig.spec?.['findById'])
    }
    if (allowed.has('update')) {
      const pub = await checkPublic(col.access?.update)
      itemItem.patch = buildUpdateOp(slug, label, pluralLabel, docRef, updateBodyRef, pub, openapiConfig.spec?.['update'])
    }
    if (allowed.has('delete')) {
      const pub = await checkPublic(col.access?.delete)
      itemItem.delete = buildDeleteOp(slug, label, pluralLabel, pub, openapiConfig.spec?.['delete'])
    }

    if (Object.keys(collItem).length > 0) {
      paths[collPath] = collItem
    }
    if (Object.keys(itemItem).length > 0) {
      paths[itemPath] = itemItem
    }

    for (const custom of openapiConfig.customEndpoints ?? []) {
      const customItem = (paths[custom.path] ?? {}) as OpenAPIV3_1.PathItemObject
      ;(customItem as Record<string, unknown>)[custom.method.toLowerCase()] = custom.operation
      paths[custom.path] = customItem
    }

    if (col.auth) {
      if (allowed.has('login')) {
        paths[`${apiBase}/${slug}/login`] = {
          post: buildLoginOp(slug, pluralLabel, docRef, openapiConfig.spec?.['login']),
        }
      }
      if (allowed.has('logout')) {
        paths[`${apiBase}/${slug}/logout`] = {
          post: buildLogoutOp(slug, pluralLabel, openapiConfig.spec?.['logout']),
        }
      }
      if (allowed.has('me')) {
        paths[`${apiBase}/${slug}/me`] = {
          get: buildMeOp(slug, pluralLabel, docRef, openapiConfig.spec?.['me']),
        }
      }
      if (allowed.has('refreshToken')) {
        paths[`${apiBase}/${slug}/refresh-token`] = {
          post: buildRefreshTokenOp(slug, pluralLabel, docRef, openapiConfig.spec?.['refreshToken']),
        }
      }
      if (allowed.has('forgotPassword')) {
        paths[`${apiBase}/${slug}/forgot-password`] = {
          post: buildForgotPasswordOp(slug, pluralLabel, openapiConfig.spec?.['forgotPassword']),
        }
      }
      if (allowed.has('resetPassword')) {
        paths[`${apiBase}/${slug}/reset-password`] = {
          post: buildResetPasswordOp(slug, pluralLabel, docRef, openapiConfig.spec?.['resetPassword']),
        }
      }
    }
  }

  for (const global of (config as { globals: unknown[] }).globals) {
    const g = global as {
      custom?: Record<string, unknown>
      slug: string
      label?: unknown
      access?: Record<string, unknown>
      flattenedFields: unknown[]
    }
    const openapiConfig = g.custom?.['__openapi'] as GlobalOpenAPIConfig | undefined
    if (!openapiConfig) continue

    const allowed = openapiConfig.endpoints
      ? await openapiConfig.endpoints({ global: g as Parameters<typeof buildGlobalSchemas>[0] })
      : new Set(ALL_GLOBAL_ENDPOINTS)

    const { documentOrNull, writeBody } = buildGlobalSchemas(
      g as Parameters<typeof buildGlobalSchemas>[0],
      config,
    )
    const label = resolveLabel(g.label as Parameters<typeof resolveLabel>[0], g.slug)
    const docRef = `${g.slug}GlobalDocument`
    const writeBodyRef = `${g.slug}GlobalWriteBody`

    schemas[docRef] = documentOrNull as OpenAPIV3_1.SchemaObject
    schemas[writeBodyRef] = writeBody

    const globalPath = `${apiBase}/globals/${g.slug}`
    const globalItem: OpenAPIV3_1.PathItemObject = {}

    if (allowed.has('find')) {
      const pub = await checkPublic(g.access?.['read'])
      globalItem.get = buildGlobalFindOp(g.slug, label, docRef, pub, openapiConfig.spec?.['find'])
    }
    if (allowed.has('update')) {
      const pub = await checkPublic(g.access?.['update'])
      globalItem.post = buildGlobalUpdateOp(g.slug, label, docRef, writeBodyRef, pub, openapiConfig.spec?.['update'])
    }

    if (Object.keys(globalItem).length > 0) {
      paths[globalPath] = globalItem
    }
  }

  const baseDoc: OpenAPIV3_1.Document = {
    openapi: '3.1.0',
    info: options.info ?? { title: 'API', version: '1.0.0' },
    paths,
    components: {
      schemas,
      securitySchemes: {
        jwtAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
      },
    },
  }

  const merged = options.spec ? deepMerge(baseDoc, options.spec as Partial<OpenAPIV3_1.Document>) : baseDoc
  return resolveRefs(merged) as OpenAPIV3_1.Document
}
