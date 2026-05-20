import type { OpenAPIV3_1 } from 'openapi-types'
import type { AuthEndpointName, CrudEndpointName, GlobalEndpointName } from '../types.js'
import { deepMerge } from '../core/utils.js'

export const ALL_CRUD_ENDPOINTS: CrudEndpointName[] = [
  'list',
  'findById',
  'create',
  'update',
  'delete',
]

export const ALL_AUTH_ENDPOINTS: AuthEndpointName[] = [
  'login',
  'logout',
  'me',
  'refreshToken',
  'forgotPassword',
  'resetPassword',
]

export const ALL_GLOBAL_ENDPOINTS: GlobalEndpointName[] = ['find', 'update']

/** Reused across all protected operations — avoids allocating a new array per call. */
const JWT_SECURITY = [{ jwtAuth: [] }]

const UNAUTHORIZED: OpenAPIV3_1.ResponseObject = { description: 'Unauthorized' }
const NOT_FOUND: OpenAPIV3_1.ResponseObject = { description: 'Not Found' }

function withOverride<T extends object>(base: T, override?: Partial<T>): T {
  return override ? deepMerge(base, override) : base
}

function idParam(): OpenAPIV3_1.ParameterObject {
  return { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
}

function depthParam(): OpenAPIV3_1.ParameterObject {
  return { name: 'depth', in: 'query', schema: { type: 'integer' } }
}

function listParams(): OpenAPIV3_1.ParameterObject[] {
  return [
    { name: 'where', in: 'query', schema: { type: 'object' }, style: 'deepObject', explode: true },
    { name: 'limit', in: 'query', schema: { type: 'integer' } },
    { name: 'page', in: 'query', schema: { type: 'integer' } },
    { name: 'sort', in: 'query', schema: { type: 'string' } },
    depthParam(),
  ]
}

function jsonBody(schemaRef: string): OpenAPIV3_1.RequestBodyObject {
  return {
    required: true,
    content: { 'application/json': { schema: { $ref: schemaRef } } },
  }
}

function jsonResponse(description: string, schemaRef: string): OpenAPIV3_1.ResponseObject {
  return {
    description,
    content: { 'application/json': { schema: { $ref: schemaRef } } },
  }
}

function messageResponse(description: string): OpenAPIV3_1.ResponseObject {
  return {
    description,
    content: {
      'application/json': {
        schema: { type: 'object', properties: { message: { type: 'string' } } },
      },
    },
  }
}

/**
 * Adds JWT bearer security to `op` when the operation is not public.
 * Also injects a `401 Unauthorized` response for protected operations so API
 * consumers know authentication is required.
 */
function applyJwt(op: OpenAPIV3_1.OperationObject, pub: boolean): OpenAPIV3_1.OperationObject {
  if (!pub) {
    return {
      ...op,
      security: JWT_SECURITY,
      responses: { ...op.responses, '401': UNAUTHORIZED },
    }
  }
  return op
}

function userAuthResponse(docRef: string, tokenKey = 'token'): OpenAPIV3_1.ResponseObject {
  return {
    description: 'OK',
    content: {
      'application/json': {
        schema: {
          type: 'object',
          properties: {
            user: { $ref: `#/components/schemas/${docRef}` },
            [tokenKey]: { type: 'string' },
            exp: { type: 'integer' },
          },
        },
      },
    },
  }
}

/** Builds the `GET /{slug}` list operation. */
export function buildListOp(
  slug: string,
  pluralLabel: string,
  docRef: string,
  pub: boolean,
  override?: Partial<OpenAPIV3_1.OperationObject>,
): OpenAPIV3_1.OperationObject {
  const base = applyJwt(
    {
      operationId: `${slug}_list`,
      summary: `List ${pluralLabel}`,
      tags: [pluralLabel],
      parameters: listParams(),
      responses: {
        '200': {
          description: 'OK',
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  docs: { type: 'array', items: { $ref: `#/components/schemas/${docRef}` } },
                  totalDocs: { type: 'integer' },
                  limit: { type: 'integer' },
                  totalPages: { type: 'integer' },
                  page: { type: 'integer' },
                  pagingCounter: { type: 'integer' },
                  hasPrevPage: { type: 'boolean' },
                  hasNextPage: { type: 'boolean' },
                  prevPage: { oneOf: [{ type: 'integer' }, { type: 'null' }] },
                  nextPage: { oneOf: [{ type: 'integer' }, { type: 'null' }] },
                },
              },
            },
          },
        },
      },
    },
    pub,
  )
  return withOverride(base, override)
}

/** Builds the `POST /{slug}` create operation. */
export function buildCreateOp(
  slug: string,
  label: string,
  pluralLabel: string,
  docRef: string,
  bodyRef: string,
  pub: boolean,
  override?: Partial<OpenAPIV3_1.OperationObject>,
): OpenAPIV3_1.OperationObject {
  const base = applyJwt(
    {
      operationId: `${slug}_create`,
      summary: `Create ${label}`,
      tags: [pluralLabel],
      requestBody: jsonBody(`#/components/schemas/${bodyRef}`),
      responses: { '201': jsonResponse('Created', `#/components/schemas/${docRef}`) },
    },
    pub,
  )
  return withOverride(base, override)
}

/** Builds the `GET /{slug}/{id}` find-by-ID operation. */
export function buildFindByIdOp(
  slug: string,
  label: string,
  pluralLabel: string,
  docRef: string,
  pub: boolean,
  override?: Partial<OpenAPIV3_1.OperationObject>,
): OpenAPIV3_1.OperationObject {
  const base = applyJwt(
    {
      operationId: `${slug}_findById`,
      summary: `Get ${label} by ID`,
      tags: [pluralLabel],
      parameters: [idParam(), depthParam()],
      responses: {
        '200': jsonResponse('OK', `#/components/schemas/${docRef}`),
        '404': NOT_FOUND,
      },
    },
    pub,
  )
  return withOverride(base, override)
}

/** Builds the `PATCH /{slug}/{id}` update operation. */
export function buildUpdateOp(
  slug: string,
  label: string,
  pluralLabel: string,
  docRef: string,
  bodyRef: string,
  pub: boolean,
  override?: Partial<OpenAPIV3_1.OperationObject>,
): OpenAPIV3_1.OperationObject {
  const base = applyJwt(
    {
      operationId: `${slug}_update`,
      summary: `Update ${label}`,
      tags: [pluralLabel],
      parameters: [idParam()],
      requestBody: jsonBody(`#/components/schemas/${bodyRef}`),
      responses: {
        '200': jsonResponse('OK', `#/components/schemas/${docRef}`),
        '404': NOT_FOUND,
      },
    },
    pub,
  )
  return withOverride(base, override)
}

/** Builds the `DELETE /{slug}/{id}` delete operation. */
export function buildDeleteOp(
  slug: string,
  label: string,
  pluralLabel: string,
  pub: boolean,
  override?: Partial<OpenAPIV3_1.OperationObject>,
): OpenAPIV3_1.OperationObject {
  const base = applyJwt(
    {
      operationId: `${slug}_delete`,
      summary: `Delete ${label}`,
      tags: [pluralLabel],
      parameters: [idParam()],
      responses: {
        '200': messageResponse('OK'),
        '404': NOT_FOUND,
      },
    },
    pub,
  )
  return withOverride(base, override)
}

/** Builds the `POST /{slug}/login` operation for auth-enabled collections. */
export function buildLoginOp(
  slug: string,
  pluralLabel: string,
  docRef: string,
  override?: Partial<OpenAPIV3_1.OperationObject>,
): OpenAPIV3_1.OperationObject {
  const base: OpenAPIV3_1.OperationObject = {
    operationId: `${slug}_login`,
    summary: `Login ${pluralLabel}`,
    tags: [pluralLabel],
    requestBody: {
      required: true,
      content: {
        'application/json': {
          schema: {
            type: 'object',
            required: ['email', 'password'],
            properties: {
              email: { type: 'string', format: 'email' },
              password: { type: 'string' },
            },
          },
        },
      },
    },
    responses: { '200': userAuthResponse(docRef) },
  }
  return withOverride(base, override)
}

/** Builds the `POST /{slug}/logout` operation for auth-enabled collections. */
export function buildLogoutOp(
  slug: string,
  pluralLabel: string,
  override?: Partial<OpenAPIV3_1.OperationObject>,
): OpenAPIV3_1.OperationObject {
  const base = applyJwt(
    {
      operationId: `${slug}_logout`,
      summary: `Logout ${pluralLabel}`,
      tags: [pluralLabel],
      responses: { '200': messageResponse('Logout successful') },
    },
    false,
  )
  return withOverride(base, override)
}

/** Builds the `GET /{slug}/me` operation for auth-enabled collections. */
export function buildMeOp(
  slug: string,
  pluralLabel: string,
  docRef: string,
  override?: Partial<OpenAPIV3_1.OperationObject>,
): OpenAPIV3_1.OperationObject {
  const base = applyJwt(
    {
      operationId: `${slug}_me`,
      summary: `Get current ${pluralLabel} (me)`,
      tags: [pluralLabel],
      responses: { '200': userAuthResponse(docRef) },
    },
    false,
  )
  return withOverride(base, override)
}

/** Builds the `POST /{slug}/refresh-token` operation for auth-enabled collections. */
export function buildRefreshTokenOp(
  slug: string,
  pluralLabel: string,
  docRef: string,
  override?: Partial<OpenAPIV3_1.OperationObject>,
): OpenAPIV3_1.OperationObject {
  const base = applyJwt(
    {
      operationId: `${slug}_refreshToken`,
      summary: `Refresh ${pluralLabel} token`,
      tags: [pluralLabel],
      responses: { '200': userAuthResponse(docRef, 'refreshedToken') },
    },
    false,
  )
  return withOverride(base, override)
}

/** Builds the `POST /{slug}/forgot-password` operation for auth-enabled collections. */
export function buildForgotPasswordOp(
  slug: string,
  pluralLabel: string,
  override?: Partial<OpenAPIV3_1.OperationObject>,
): OpenAPIV3_1.OperationObject {
  const base: OpenAPIV3_1.OperationObject = {
    operationId: `${slug}_forgotPassword`,
    summary: `Forgot ${pluralLabel} password`,
    tags: [pluralLabel],
    requestBody: {
      required: true,
      content: {
        'application/json': {
          schema: {
            type: 'object',
            required: ['email'],
            properties: { email: { type: 'string', format: 'email' } },
          },
        },
      },
    },
    responses: { '200': messageResponse('Password reset email sent') },
  }
  return withOverride(base, override)
}

/** Builds the `POST /{slug}/reset-password` operation for auth-enabled collections. */
export function buildResetPasswordOp(
  slug: string,
  pluralLabel: string,
  docRef: string,
  override?: Partial<OpenAPIV3_1.OperationObject>,
): OpenAPIV3_1.OperationObject {
  const base: OpenAPIV3_1.OperationObject = {
    operationId: `${slug}_resetPassword`,
    summary: `Reset ${pluralLabel} password`,
    tags: [pluralLabel],
    requestBody: {
      required: true,
      content: {
        'application/json': {
          schema: {
            type: 'object',
            required: ['token', 'password'],
            properties: {
              token: { type: 'string' },
              password: { type: 'string' },
            },
          },
        },
      },
    },
    responses: {
      '200': {
        description: 'Password reset successful',
        content: {
          'application/json': {
            schema: {
              type: 'object',
              properties: {
                token: { type: 'string' },
                user: { $ref: `#/components/schemas/${docRef}` },
              },
            },
          },
        },
      },
    },
  }
  return withOverride(base, override)
}

/** Builds the `POST /{slug}` multipart upload operation for upload-enabled collections. */
export function buildUploadOp(
  slug: string,
  label: string,
  pluralLabel: string,
  docRef: string,
  pub: boolean,
  override?: Partial<OpenAPIV3_1.OperationObject>,
): OpenAPIV3_1.OperationObject {
  const base = applyJwt(
    {
      operationId: `${slug}_upload`,
      summary: `Upload ${label}`,
      tags: [pluralLabel],
      requestBody: {
        required: true,
        content: {
          'multipart/form-data': {
            schema: {
              type: 'object',
              properties: { file: { type: 'string', format: 'binary' } },
            },
          },
        },
      },
      responses: {
        '201': {
          description: 'Created',
          content: {
            'application/json': {
              schema: {
                allOf: [
                  { $ref: `#/components/schemas/${docRef}` },
                  {
                    type: 'object',
                    properties: {
                      filename: { type: 'string' },
                      mimeType: { type: 'string' },
                      filesize: { type: 'integer' },
                      url: { type: 'string' },
                    },
                  },
                ],
              },
            },
          },
        },
      },
    },
    pub,
  )
  return withOverride(base, override)
}

/** Builds the `GET /globals/{slug}` find operation. */
export function buildGlobalFindOp(
  slug: string,
  label: string,
  docRef: string,
  pub: boolean,
  override?: Partial<OpenAPIV3_1.OperationObject>,
): OpenAPIV3_1.OperationObject {
  const base = applyJwt(
    {
      operationId: `${slug}_find`,
      summary: `Get ${label}`,
      tags: [label],
      responses: { '200': jsonResponse('OK', `#/components/schemas/${docRef}`) },
    },
    pub,
  )
  return withOverride(base, override)
}

/** Builds the `POST /globals/{slug}` update operation. */
export function buildGlobalUpdateOp(
  slug: string,
  label: string,
  docRef: string,
  bodyRef: string,
  pub: boolean,
  override?: Partial<OpenAPIV3_1.OperationObject>,
): OpenAPIV3_1.OperationObject {
  const base = applyJwt(
    {
      operationId: `${slug}_update`,
      summary: `Update ${label}`,
      tags: [label],
      requestBody: jsonBody(`#/components/schemas/${bodyRef}`),
      responses: { '200': jsonResponse('OK', `#/components/schemas/${docRef}`) },
    },
    pub,
  )
  return withOverride(base, override)
}
