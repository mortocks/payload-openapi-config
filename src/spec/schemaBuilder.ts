import type { OpenAPIV3_1 } from 'openapi-types'
import type {
  FlattenedField,
  LabelFunction,
  SanitizedCollectionConfig,
  SanitizedConfig,
  SanitizedGlobalConfig,
  StaticLabel,
} from 'payload'
import { entityToJSONSchema, fieldsToJSONSchema } from 'payload'
import { fieldAffectsData } from 'payload/shared'

/** Schemas derived from a collection config for use in the OpenAPI spec. */
export interface CollectionSchemas {
  document: OpenAPIV3_1.SchemaObject
  postBody: OpenAPIV3_1.SchemaObject
  patchBody: OpenAPIV3_1.SchemaObject
  /** Per-field operator schema for Payload's `where` query syntax. Not yet wired into spec output. */
  queryFilter: OpenAPIV3_1.SchemaObject
}

/** Schemas derived from a global config for use in the OpenAPI spec. */
export interface GlobalSchemas {
  document: OpenAPIV3_1.SchemaObject
  documentOrNull: OpenAPIV3_1.SchemaObject
  writeBody: OpenAPIV3_1.SchemaObject
}

const WRITE_EXCLUDE = new Set(['id', 'createdAt', 'updatedAt'])

export function resolveLabel(
  label: LabelFunction | StaticLabel | undefined,
  slug: string,
): string {
  if (!label) return slug
  if (typeof label === 'string') return label
  if (typeof label === 'function') return slug
  // Record<string, string> i18n map
  return (label as Record<string, string>)['en'] ?? slug
}

function isHidden(field: FlattenedField): boolean {
  return 'hidden' in field && field.hidden === true
}

function prepareBlock(block: Record<string, unknown>): Record<string, unknown> {
  // Single allocation: strip interfaceName then mutate the fresh copy to update flattenedFields.
  const { interfaceName: _, ...result } = block
  result['flattenedFields'] = prepareFields(block['flattenedFields'] as FlattenedField[])
  return result
}

/**
 * Strips `interfaceName` from fields (prevents `$ref` to non-existent definitions) and
 * removes fields with `hidden: true`. Processes nested fields recursively.
 */
export function prepareFields(fields: FlattenedField[]): FlattenedField[] {
  return fields.filter((f) => !isHidden(f)).map((field) => {
    switch (field.type) {
      case 'array':
      case 'group': {
        const { interfaceName: _, ...result } = field as typeof field & { interfaceName?: string }
        ;(result as typeof field).flattenedFields = prepareFields(field.flattenedFields)
        return result as FlattenedField
      }
      case 'blocks': {
        const f = field as typeof field & {
          blocks: Record<string, unknown>[]
          blockReferences?: (string | Record<string, unknown>)[]
        }
        return {
          ...f,
          blocks: f.blocks.map(prepareBlock),
          blockReferences: f.blockReferences?.map((ref) =>
            typeof ref === 'string' ? ref : prepareBlock(ref),
          ),
        } as unknown as FlattenedField
      }
      case 'tab': {
        const f = field as typeof field & { flattenedFields: FlattenedField[] }
        return { ...f, flattenedFields: prepareFields(f.flattenedFields) } as FlattenedField
      }
      case 'select':
      case 'radio': {
        const { interfaceName: _, ...rest } = field as typeof field & { interfaceName?: string }
        return rest as FlattenedField
      }
      default:
        return field
    }
  })
}

function buildWriteProperties(
  writeFields: FlattenedField[],
  config: SanitizedConfig,
): { properties: Record<string, OpenAPIV3_1.SchemaObject>; required: string[] } {
  const base = fieldsToJSONSchema({}, writeFields, new Map(), config)
  const properties: Record<string, OpenAPIV3_1.SchemaObject> = {}

  // Pre-build a name → field map so the inner lookup is O(1) instead of O(n).
  const fieldByName = new Map(
    writeFields
      .filter(fieldAffectsData)
      .map((f) => [(f as { name: string }).name, f]),
  )

  for (const [key, val] of Object.entries(base.properties ?? {})) {
    const field = fieldByName.get(key)
    if (field && (field.type === 'relationship' || field.type === 'upload')) {
      const rel = field as typeof field & { relationTo: string | string[]; hasMany?: boolean }
      const target = Array.isArray(rel.relationTo)
        ? rel.relationTo.join(' | ')
        : String(rel.relationTo)
      properties[key] = rel.hasMany
        ? {
            type: 'array',
            items: { type: 'string' },
            description: `IDs of related ${target}`,
          }
        : { type: 'string', description: `ID of related ${target}` }
    } else {
      properties[key] = val as OpenAPIV3_1.SchemaObject
    }
  }

  return { properties, required: (base.required ?? []) as string[] }
}

// ── Query filter schema ────────────────────────────────────────────────────

const existsOp: OpenAPIV3_1.SchemaObject = { type: 'boolean' }
const stringVal: OpenAPIV3_1.SchemaObject = { type: 'string' }
const numberVal: OpenAPIV3_1.SchemaObject = { type: 'number' }
const boolVal: OpenAPIV3_1.SchemaObject = { type: 'boolean' }
const stringOrArray: OpenAPIV3_1.SchemaObject = {
  oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }],
}
const numberOrArray: OpenAPIV3_1.SchemaObject = {
  oneOf: [{ type: 'number' }, { type: 'array', items: { type: 'number' } }],
}

type FieldOperators = Record<string, OpenAPIV3_1.SchemaObject>

const STRING_OPS: FieldOperators = {
  equals: stringVal, not_equals: stringVal, like: stringVal, contains: stringVal,
  in: stringOrArray, not_in: stringOrArray, all: stringOrArray, exists: existsOp,
}
const NUMBER_OPS: FieldOperators = {
  equals: numberVal, not_equals: numberVal,
  greater_than: numberVal, greater_than_or_equal: numberVal,
  less_than: numberVal, less_than_or_equal: numberVal,
  in: numberOrArray, not_in: numberOrArray, all: numberOrArray, exists: existsOp,
}
const DATE_OPS: FieldOperators = {
  equals: stringVal, not_equals: stringVal,
  greater_than: stringVal, greater_than_or_equal: stringVal,
  less_than: stringVal, less_than_or_equal: stringVal,
  in: stringOrArray, not_in: stringOrArray, exists: existsOp,
}
const BOOL_OPS: FieldOperators = { equals: boolVal, not_equals: boolVal, exists: existsOp }
const SELECT_OPS: FieldOperators = {
  equals: stringVal, not_equals: stringVal,
  in: stringOrArray, not_in: stringOrArray, all: stringOrArray, exists: existsOp,
}

const FIELD_OPERATORS: Record<string, FieldOperators | undefined> = {
  text: STRING_OPS, email: STRING_OPS, textarea: STRING_OPS, code: STRING_OPS, richText: STRING_OPS,
  number: NUMBER_OPS,
  date: DATE_OPS,
  checkbox: BOOL_OPS,
  select: SELECT_OPS, radio: SELECT_OPS,
  relationship: SELECT_OPS, upload: SELECT_OPS,
}

function operatorsForField(field: FlattenedField): FieldOperators | null {
  return FIELD_OPERATORS[field.type] ?? null
}

function buildQueryFilterSchema(fields: FlattenedField[]): OpenAPIV3_1.SchemaObject {
  const properties: Record<string, OpenAPIV3_1.SchemaObject> = {}

  for (const field of fields) {
    if (!fieldAffectsData(field)) continue
    const ops = operatorsForField(field)
    if (!ops) continue
    properties[(field as { name: string }).name] = { type: 'object', properties: ops }
  }

  // and/or accept arrays of the same filter shape; use a plain object rather than
  // a self-referential schema to avoid a circular object graph that breaks JSON.stringify
  const anyFilter: OpenAPIV3_1.SchemaObject = { type: 'object' }
  properties['and'] = { type: 'array', items: anyFilter }
  properties['or'] = { type: 'array', items: anyFilter }

  return { type: 'object', properties }
}

/** Derives OpenAPI schemas for a collection: the full document schema, POST body, and PATCH body. */
export function buildCollectionSchemas(
  entity: SanitizedCollectionConfig,
  config: SanitizedConfig,
): CollectionSchemas {
  const preparedFields = prepareFields(entity.flattenedFields)
  const prepared = { ...entity, flattenedFields: preparedFields }
  const document = entityToJSONSchema(config, prepared, new Map(), 'text') as OpenAPIV3_1.SchemaObject

  const writeFields = preparedFields.filter(
    (f) => !(fieldAffectsData(f) && WRITE_EXCLUDE.has((f as { name: string }).name)),
  )
  const { properties, required } = buildWriteProperties(writeFields, config)

  const postBody: OpenAPIV3_1.SchemaObject = {
    type: 'object',
    properties,
    ...(required.length > 0 ? { required } : {}),
  }
  const patchBody: OpenAPIV3_1.SchemaObject = { type: 'object', properties }
  const queryFilter = buildQueryFilterSchema(preparedFields)

  return { document, postBody, patchBody, queryFilter }
}

/** Derives OpenAPI schemas for a global: the document schema, nullable document (for GET), and write body. */
export function buildGlobalSchemas(
  entity: SanitizedGlobalConfig,
  config: SanitizedConfig,
): GlobalSchemas {
  const preparedFields = prepareFields(entity.flattenedFields)
  const prepared = { ...entity, flattenedFields: preparedFields }
  const document = entityToJSONSchema(config, prepared, new Map(), 'text') as OpenAPIV3_1.SchemaObject
  const documentOrNull: OpenAPIV3_1.SchemaObject = { oneOf: [document, { type: 'null' }] }

  const writeFields = preparedFields.filter(
    (f) => !(fieldAffectsData(f) && WRITE_EXCLUDE.has((f as { name: string }).name)),
  )
  const { properties } = buildWriteProperties(writeFields, config)
  const writeBody: OpenAPIV3_1.SchemaObject = { type: 'object', properties }

  return { document, documentOrNull, writeBody }
}
