import type { Plugin } from 'payload'
import type { PluginOptions } from './types.js'
import * as specCache from './core/cache.js'
import { generateSpec } from './spec/specGenerator.js'

export { withSpec } from './wrappers/withSpec.js'
export { withGlobalSpec } from './wrappers/withGlobalSpec.js'
export { readOnly, publicOnly, endpoints, excludingEndpoints, operations } from './filters.js'
export { invalidate as invalidateSpecCache } from './core/cache.js'
export type {
  PluginOptions,
  CollectionOpenAPIConfig,
  GlobalOpenAPIConfig,
  CustomEndpointSpec,
  CollectionEndpointName,
  GlobalEndpointName,
  EndpointMap,
  GlobalEndpointMap,
  EndpointFilter,
  GlobalEndpointFilter,
} from './types.js'

/** Plugin factory — add to your Payload `plugins` array. Pass `{ enabled: false }` to disable per-environment. */
export default function payloadOpenAPIConfig(options: PluginOptions = {}): Plugin {
  return (config) => {
    if (options.enabled === false) return config

    const specEndpoint = options.specEndpoint ?? '/openapi.json'

    return {
      ...config,
      endpoints: [
        ...(config.endpoints ?? []),
        {
          method: 'get',
          path: specEndpoint,
          handler: async (req) => {
            const cached = specCache.get()
            if (cached) return Response.json(cached)
            const spec = await generateSpec(req.payload as Parameters<typeof generateSpec>[0], options)
            specCache.set(spec)
            return Response.json(spec)
          },
        },
      ],
    }
  }
}
