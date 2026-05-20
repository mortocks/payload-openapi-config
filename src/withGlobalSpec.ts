import type { GlobalConfig } from 'payload'
import type { GlobalOpenAPIConfig } from './types.js'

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
