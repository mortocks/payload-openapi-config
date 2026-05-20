import type { GlobalConfig } from 'payload'
import type { GlobalOpenAPIConfig } from '../types.js'

/** Opts a global into the generated OpenAPI spec. Pass a config to restrict endpoints or override operations. */
export function withGlobalSpec(
  global: GlobalConfig,
  config: GlobalOpenAPIConfig = {},
): GlobalConfig {
  return {
    ...global,
    custom: {
      ...global.custom,
      __openapi: config,
    },
  }
}
