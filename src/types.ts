import type { OpenAPIV3_1 } from 'openapi-types'

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD' | 'OPTIONS'

// Refined per-task as filter helpers are implemented (task 04)
export type EndpointFilter = unknown

export interface CollectionOpenAPIConfig {
  endpoints?: EndpointFilter
  spec?: Record<string, Partial<OpenAPIV3_1.OperationObject>>
  customEndpoints?: CustomEndpointSpec[]
}

export interface GlobalOpenAPIConfig {
  endpoints?: EndpointFilter
  spec?: Record<string, Partial<OpenAPIV3_1.OperationObject>>
}

export interface CustomEndpointSpec {
  path: string
  method: HttpMethod
  operation: OpenAPIV3_1.OperationObject
}

export interface PluginOptions {
  enabled?: boolean
  specEndpoint?: string
  info?: OpenAPIV3_1.InfoObject
  spec?: Partial<OpenAPIV3_1.Document>
}
