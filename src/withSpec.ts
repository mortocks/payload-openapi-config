import type { CollectionConfig } from 'payload'
import type { CollectionOpenAPIConfig } from './types.js'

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
