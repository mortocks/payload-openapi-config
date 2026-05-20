import type { OpenAPIV3_1 } from 'openapi-types'
import type { SanitizedCollectionConfig, SanitizedConfig, SanitizedGlobalConfig } from 'payload'
import type {
  PluginOptions,
  CollectionOpenAPIConfig,
  GlobalOpenAPIConfig,
  CollectionEndpointName,
  CustomEndpointSpec,
  EndpointMap,
  GlobalEndpointMap,
} from '../types.js'
import { isPublic, type AccessFn } from '../core/accessDetector.js'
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

/** Minimal shape of the Payload instance required for spec generation. */
interface GenerateSpecPayload {
  collections: Record<string, { config: SanitizedCollectionConfig }>
  config: SanitizedConfig
}

/**
 * Local path-item type that holds only the HTTP method → operation mappings we build.
 *
 * `OpenAPIV3_1.PathItemObject` is defined in openapi-types 12 as
 * `Modify<OpenAPIV3.PathItemObject> & { [method]?: OpenAPIV3_1.OperationObject }`, an
 * intersection that forces every operation to simultaneously satisfy both the v3.0 and
 * v3.1 operation shapes. That constraint is impossible to meet at the TypeScript level
 * because the two `RequestBodyObject` types differ. We build with this plain alias and
 * cast to `OpenAPIV3_1.PathsObject` once at document assembly.
 */
type PathItem = Partial<
  Record<
    'get' | 'post' | 'put' | 'patch' | 'delete' | 'options' | 'head' | 'trace',
    OpenAPIV3_1.OperationObject
  >
>

type CollectionSpec = Partial<Record<CollectionEndpointName, Partial<OpenAPIV3_1.OperationObject>>>

async function checkPublic(fn: unknown): Promise<boolean> {
  if (typeof fn !== 'function') return false
  return isPublic(fn as AccessFn)
}

async function readPublicIfNecessary(
  col: SanitizedCollectionConfig,
  allowed: EndpointMap,
): Promise<boolean> {
  if (!allowed.has('list') && !allowed.has('findById')) return false
  return checkPublic(col.access?.read)
}

function assemblePaths(
  collItem: PathItem,
  itemItem: PathItem,
  customEndpoints: CustomEndpointSpec[],
  apiBase: string,
  slug: string,
): Record<string, PathItem> {
  const paths: Record<string, PathItem> = {}
  if (Object.keys(collItem).length > 0) paths[`${apiBase}/${slug}`] = collItem
  if (Object.keys(itemItem).length > 0) paths[`${apiBase}/${slug}/{id}`] = itemItem
  for (const custom of customEndpoints) {
    paths[custom.path] ??= {}
    ;(paths[custom.path] as Record<string, unknown>)[custom.method.toLowerCase()] = custom.operation
  }
  return paths
}

type AuthEntry = readonly [
  name: CollectionEndpointName,
  suffix: string,
  method: 'get' | 'post',
  build: () => OpenAPIV3_1.OperationObject,
]

/**
 * Builds auth-specific path items (login, logout, me, etc.) for a single auth-enabled collection.
 * Returns a plain record to keep the return type independent of `OpenAPIV3_1.PathsObject`.
 */
function buildAuthPaths(
  apiBase: string,
  slug: string,
  pluralLabel: string,
  docRef: string,
  allowed: EndpointMap,
  spec: CollectionOpenAPIConfig['spec'],
): Record<string, PathItem> {
  const entries: AuthEntry[] = [
    ['login', 'login', 'post', () => buildLoginOp(slug, pluralLabel, docRef, spec?.['login'])],
    ['logout', 'logout', 'post', () => buildLogoutOp(slug, pluralLabel, spec?.['logout'])],
    ['me', 'me', 'get', () => buildMeOp(slug, pluralLabel, docRef, spec?.['me'])],
    [
      'refreshToken',
      'refresh-token',
      'post',
      () => buildRefreshTokenOp(slug, pluralLabel, docRef, spec?.['refreshToken']),
    ],
    [
      'forgotPassword',
      'forgot-password',
      'post',
      () => buildForgotPasswordOp(slug, pluralLabel, spec?.['forgotPassword']),
    ],
    [
      'resetPassword',
      'reset-password',
      'post',
      () => buildResetPasswordOp(slug, pluralLabel, docRef, spec?.['resetPassword']),
    ],
  ]
  const result: Record<string, PathItem> = {}
  for (const [name, suffix, method, build] of entries) {
    if (allowed.has(name)) result[`${apiBase}/${slug}/${suffix}`] = { [method]: build() }
  }
  return result
}

async function resolveCollectionAllowed(
  col: SanitizedCollectionConfig,
  openapiConfig: CollectionOpenAPIConfig,
): Promise<EndpointMap> {
  if (openapiConfig.endpoints) return openapiConfig.endpoints({ collection: col })
  const crudBase = col.upload
    ? ALL_CRUD_ENDPOINTS.filter((n) => n !== 'create')
    : ALL_CRUD_ENDPOINTS
  return new Set<CollectionEndpointName>([
    ...crudBase,
    ...(col.auth ? ALL_AUTH_ENDPOINTS : []),
    ...(col.upload ? (['upload'] as CollectionEndpointName[]) : []),
  ])
}

async function buildCrudPathItems(
  col: SanitizedCollectionConfig,
  allowed: EndpointMap,
  slug: string,
  label: string,
  pluralLabel: string,
  docRef: string,
  createBodyRef: string,
  updateBodyRef: string,
  readPub: boolean,
  s: CollectionSpec,
): Promise<{ collItem: PathItem; itemItem: PathItem }> {
  const access = col.access ?? {}
  const collItem: PathItem = {}
  const itemItem: PathItem = {}

  if (allowed.has('list')) {
    collItem.get = buildListOp(slug, pluralLabel, docRef, readPub, s['list'])
  }
  if (allowed.has('create')) {
    collItem.post = buildCreateOp(
      slug,
      label,
      pluralLabel,
      docRef,
      createBodyRef,
      await checkPublic(access.create),
      s['create'],
    )
  }
  if (allowed.has('upload') && col.upload) {
    collItem.post = buildUploadOp(
      slug,
      label,
      pluralLabel,
      docRef,
      await checkPublic(access.create),
      s['upload'],
    )
  }
  if (allowed.has('findById')) {
    itemItem.get = buildFindByIdOp(slug, label, pluralLabel, docRef, readPub, s['findById'])
  }
  if (allowed.has('update')) {
    itemItem.patch = buildUpdateOp(
      slug,
      label,
      pluralLabel,
      docRef,
      updateBodyRef,
      await checkPublic(access.update),
      s['update'],
    )
  }
  if (allowed.has('delete')) {
    itemItem.delete = buildDeleteOp(
      slug,
      label,
      pluralLabel,
      await checkPublic(access.delete),
      s['delete'],
    )
  }

  return { collItem, itemItem }
}

async function buildCollectionEntry(
  col: SanitizedCollectionConfig,
  openapiConfig: CollectionOpenAPIConfig,
  allowed: EndpointMap,
  config: SanitizedConfig,
  apiBase: string,
): Promise<{ schemas: Record<string, OpenAPIV3_1.SchemaObject>; paths: Record<string, PathItem> }> {
  const { document, postBody, patchBody } = buildCollectionSchemas(col, config)
  const { singular, plural } = col.labels ?? {}
  const label = resolveLabel(singular, col.slug)
  const pluralLabel = resolveLabel(plural, col.slug)
  const slug = col.slug
  const docRef = `${slug}Document`
  const createBodyRef = `${slug}CreateBody`
  const updateBodyRef = `${slug}UpdateBody`

  const schemas: Record<string, OpenAPIV3_1.SchemaObject> = { [docRef]: document }
  if (allowed.has('create')) schemas[createBodyRef] = postBody
  if (allowed.has('update')) schemas[updateBodyRef] = patchBody

  const readPub = await readPublicIfNecessary(col, allowed)
  const s: CollectionSpec = openapiConfig.spec ?? {}
  const { collItem, itemItem } = await buildCrudPathItems(
    col,
    allowed,
    slug,
    label,
    pluralLabel,
    docRef,
    createBodyRef,
    updateBodyRef,
    readPub,
    s,
  )

  const paths = assemblePaths(
    collItem,
    itemItem,
    openapiConfig.customEndpoints ?? [],
    apiBase,
    slug,
  )

  if (col.auth) {
    Object.assign(
      paths,
      buildAuthPaths(apiBase, slug, pluralLabel, docRef, allowed, openapiConfig.spec),
    )
  }

  return { schemas, paths }
}

async function buildGlobalEntry(
  g: SanitizedGlobalConfig,
  openapiConfig: GlobalOpenAPIConfig,
  allowed: GlobalEndpointMap,
  config: SanitizedConfig,
  apiBase: string,
): Promise<{ schemas: Record<string, OpenAPIV3_1.SchemaObject>; paths: Record<string, PathItem> }> {
  const { documentOrNull, writeBody } = buildGlobalSchemas(g, config)
  const label = resolveLabel(g.label, g.slug)
  const docRef = `${g.slug}GlobalDocument`
  const writeBodyRef = `${g.slug}GlobalWriteBody`
  const s = openapiConfig.spec ?? {}

  const schemas: Record<string, OpenAPIV3_1.SchemaObject> = {
    [docRef]: documentOrNull,
    [writeBodyRef]: writeBody,
  }

  const globalItem: PathItem = {}
  if (allowed.has('find')) {
    const pub = await checkPublic(g.access?.read)
    globalItem.get = buildGlobalFindOp(g.slug, label, docRef, pub, s['find'])
  }
  if (allowed.has('update')) {
    const pub = await checkPublic(g.access?.update)
    globalItem.post = buildGlobalUpdateOp(g.slug, label, docRef, writeBodyRef, pub, s['update'])
  }

  const paths: Record<string, PathItem> = {}
  if (Object.keys(globalItem).length > 0) paths[`${apiBase}/globals/${g.slug}`] = globalItem

  return { schemas, paths }
}

/**
 * Generates a complete `OpenAPIV3_1.Document` from the Payload instance and plugin options.
 *
 * Only collections/globals wrapped with `withSpec` / `withGlobalSpec` are included.
 * Endpoint filters, access-function inspection, schema derivation, and deep-merge of
 * user-provided spec fragments all happen here.
 */
export async function generateSpec(
  payload: GenerateSpecPayload,
  options: PluginOptions,
): Promise<OpenAPIV3_1.Document> {
  const config = payload.config
  const apiBase = config.routes?.api ?? '/api'
  const schemas: Record<string, OpenAPIV3_1.SchemaObject> = {}
  const paths: Record<string, PathItem> = {}

  for (const entry of Object.values(payload.collections)) {
    const col = entry.config
    const openapiConfig = col.custom?.['__openapi'] as CollectionOpenAPIConfig | undefined
    if (!openapiConfig) continue
    const allowed = await resolveCollectionAllowed(col, openapiConfig)
    const result = await buildCollectionEntry(col, openapiConfig, allowed, config, apiBase)
    Object.assign(schemas, result.schemas)
    Object.assign(paths, result.paths)
  }

  for (const g of config.globals) {
    const openapiConfig = g.custom?.['__openapi'] as GlobalOpenAPIConfig | undefined
    if (!openapiConfig) continue
    const allowed: GlobalEndpointMap = openapiConfig.endpoints
      ? await openapiConfig.endpoints({ global: g })
      : new Set(ALL_GLOBAL_ENDPOINTS)
    const result = await buildGlobalEntry(g, openapiConfig, allowed, config, apiBase)
    Object.assign(schemas, result.schemas)
    Object.assign(paths, result.paths)
  }

  const baseDoc: OpenAPIV3_1.Document = {
    openapi: '3.1.0',
    info: options.info ?? { title: 'API', version: '1.0.0' },
    paths: paths as OpenAPIV3_1.PathsObject,
    components: {
      schemas,
      securitySchemes: {
        jwtAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
      },
    },
  }

  const merged = options.spec ? deepMerge(baseDoc, options.spec) : baseDoc
  return resolveRefs(merged) as OpenAPIV3_1.Document
}
