import type { OpenAPIV3_1 } from 'openapi-types'
import type { SanitizedCollectionConfig, SanitizedGlobalConfig } from 'payload'

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD' | 'OPTIONS'

export type CrudEndpointName = 'list' | 'findById' | 'create' | 'update' | 'delete'
export type AuthEndpointName =
  | 'login'
  | 'logout'
  | 'me'
  | 'refreshToken'
  | 'forgotPassword'
  | 'resetPassword'
export type UploadEndpointName = 'upload'
export type CollectionEndpointName = CrudEndpointName | AuthEndpointName | UploadEndpointName
export type GlobalEndpointName = 'find' | 'update'

export type EndpointMap = ReadonlySet<CollectionEndpointName>
export type GlobalEndpointMap = ReadonlySet<GlobalEndpointName>

/** Receives the sanitized collection config and returns the set of endpoints to expose. */
export type EndpointFilter = (args: {
  collection: SanitizedCollectionConfig
}) => EndpointMap | Promise<EndpointMap>

/** Receives the sanitized global config and returns the set of endpoints to expose. */
export type GlobalEndpointFilter = (args: {
  global: SanitizedGlobalConfig
}) => GlobalEndpointMap | Promise<GlobalEndpointMap>

/** Per-collection OpenAPI configuration, stored in `collection.custom.__openapi`. */
export interface CollectionOpenAPIConfig {
  /** Restricts which endpoints appear in the spec. Defaults to all available endpoints. */
  endpoints?: EndpointFilter
  /** Per-operation OpenAPI fragments deep-merged over the auto-generated operation object. */
  spec?: Partial<Record<CollectionEndpointName, Partial<OpenAPIV3_1.OperationObject>>>
  /** Additional non-standard endpoints to include under this collection's paths. */
  customEndpoints?: CustomEndpointSpec[]
}

/** Per-global OpenAPI configuration, stored in `global.custom.__openapi`. */
export interface GlobalOpenAPIConfig {
  /** Restricts which endpoints appear in the spec. Defaults to `find` and `update`. */
  endpoints?: GlobalEndpointFilter
  /** Per-operation OpenAPI fragments deep-merged over the auto-generated operation object. */
  spec?: Partial<Record<GlobalEndpointName, Partial<OpenAPIV3_1.OperationObject>>>
}

/** A non-standard endpoint to include verbatim in the generated spec. */
export interface CustomEndpointSpec {
  path: string
  method: HttpMethod
  operation: OpenAPIV3_1.OperationObject
}

/** Options passed to the `payloadOpenAPIConfig()` plugin factory. */
export interface PluginOptions {
  /** Set to `false` to disable the plugin entirely (e.g. in specific environments). */
  enabled?: boolean
  /** Path at which the spec JSON is served. Defaults to `/openapi.json`. */
  specEndpoint?: string
  /** OpenAPI `info` object (title, version, description, contact, license). */
  info?: OpenAPIV3_1.InfoObject
  /**
   * Top-level OpenAPI document fragment deep-merged over the generated spec.
   * Use for `servers`, `tags`, extra `components`, or any field not settable per-collection.
   */
  spec?: Partial<OpenAPIV3_1.Document>
}
