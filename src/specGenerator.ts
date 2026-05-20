// Core orchestration: reads opted-in collections/globals, runs filters,
// generates path items and components, applies deep merge of user fragments.
// Full implementation in task 06.

import type { OpenAPIV3_1 } from 'openapi-types'
import type { PluginOptions } from './types.js'

export async function generateSpec(
  _payload: unknown,
  _options: PluginOptions,
): Promise<OpenAPIV3_1.Document> {
  throw new Error('Not implemented — task 06')
}
