import type { CollectionConfig } from 'payload'
import type { CollectionOpenAPIConfig } from '../types.js'

/** Opts a collection into the generated OpenAPI spec. Pass a config to restrict endpoints or override operations. */
export function withSpec(
  collection: CollectionConfig,
  config: CollectionOpenAPIConfig = {},
): CollectionConfig {
  return {
    ...collection,
    custom: {
      ...collection.custom,
      __openapi: config,
    },
  }
}
