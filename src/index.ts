import type { Plugin } from 'payload'
import type { PluginOptions } from './types.js'

export { withSpec } from './withSpec.js'
export { withGlobalSpec } from './withGlobalSpec.js'
export { readOnly, publicOnly, endpoints, excludingEndpoints, operations } from './filters.js'
export type { PluginOptions, CollectionOpenAPIConfig, GlobalOpenAPIConfig, EndpointFilter } from './types.js'

export default function payloadOpenAPIConfig(options: PluginOptions = {}): Plugin {
  return (config) => {
    if (options.enabled === false) return config
    // Endpoint registration implemented in task 06
    return config
  }
}
