# Operation overrides & custom endpoints

## Per-operation spec overrides

The auto-generated operation objects cover the basics: `operationId`, `summary`, `tags`, parameters, request body, and responses. Use the `spec` key in `withSpec` to deep-merge additional OpenAPI fields on top of any auto-generated operation.

```ts
import { withSpec } from 'payload-openapi-spec'
import type { OpenAPIV3_1 } from 'openapi-types'

const Posts = withSpec(
  { slug: 'posts', fields: [] },
  {
    spec: {
      list: {
        description: 'Returns a paginated list of published posts.',
        tags: ['Content', 'Posts'],
      },
      findById: {
        description: 'Returns a single post by ID.',
      },
      create: {
        description: 'Creates a new post. Requires authentication.',
        // Add a response the generator doesn't know about
        responses: {
          '422': {
            description: 'Validation error',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ValidationError' },
              },
            },
          },
        },
      },
    },
  },
)
```

The override is deep-merged, so you only need to supply the keys you want to change. The auto-generated `operationId`, `summary`, `parameters`, `requestBody`, and `responses` are all preserved unless you explicitly overwrite them.

### Overriding security

By default, operations are marked as requiring `jwtAuth` when Payload's access function isn't unconditionally public. To override:

```ts
withSpec(MyCollection, {
  spec: {
    // Mark an operation as requiring no auth in the spec (e.g. if you have other middleware)
    list: { security: [] },
    // Add an API-key scheme alongside the default JWT
    create: { security: [{ jwtAuth: [] }, { apiKey: [] }] },
  },
})
```

### Overriding the request body

```ts
withSpec(MediaCollection, {
  spec: {
    upload: {
      requestBody: {
        required: true,
        content: {
          'multipart/form-data': {
            schema: {
              type: 'object',
              properties: {
                file: { type: 'string', format: 'binary' },
                alt: { type: 'string', description: 'Alt text for the image' },
              },
              required: ['file'],
            },
          },
        },
      },
    },
  },
})
```

---

## Custom endpoints

Use `customEndpoints` to document endpoints that exist on your Payload app but aren't part of the standard CRUD or auth surface — custom route handlers, webhooks that return data, third-party proxy routes, etc.

```ts
import { withSpec } from 'payload-openapi-spec'
import type { OpenAPIV3_1 } from 'openapi-types'

const Users = withSpec(
  { slug: 'users', auth: true, fields: [] },
  {
    customEndpoints: [
      {
        path: '/api/users/verify-email',
        method: 'POST',
        operation: {
          operationId: 'users_verifyEmail',
          summary: 'Verify email address',
          tags: ['Users'],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['token'],
                  properties: {
                    token: { type: 'string' },
                  },
                },
              },
            },
          },
          responses: {
            '200': {
              description: 'Email verified successfully',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: { message: { type: 'string' } },
                  },
                },
              },
            },
          },
        },
      },
    ],
  },
)
```

Custom endpoints are added verbatim to the generated `paths` object under the path you specify. They can live on any path — not just paths under the collection's own slug.

### Multiple methods on the same path

If two custom endpoints share a path, the operations are merged onto the same path item:

```ts
customEndpoints: [
  {
    path: '/api/webhooks/stripe',
    method: 'POST',
    operation: {
      operationId: 'stripe_webhook',
      summary: 'Stripe webhook',
      responses: { '200': { description: 'OK' } },
    },
  },
  {
    path: '/api/webhooks/stripe',
    method: 'GET',
    operation: {
      operationId: 'stripe_webhook_test',
      summary: 'Test the webhook endpoint',
      responses: { '200': { description: 'OK' } },
    },
  },
]
```

---

## Adding global components

For shared schemas (like a `ValidationError` you referenced above), or extra security schemes, add them via the top-level `spec` option on the plugin:

```ts
payloadOpenAPISpec({
  spec: {
    components: {
      schemas: {
        ValidationError: {
          type: 'object',
          properties: {
            errors: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  field: { type: 'string' },
                  message: { type: 'string' },
                },
              },
            },
          },
        },
      },
      securitySchemes: {
        apiKey: {
          type: 'apiKey',
          in: 'header',
          name: 'X-API-Key',
        },
      },
    },
  },
})
```

The plugin always adds a `jwtAuth` Bearer scheme to `components.securitySchemes`. Anything you add here is merged in alongside it.
