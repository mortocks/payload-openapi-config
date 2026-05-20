# Basic usage

## Plugin setup

Import the default export and add it to the `plugins` array in your Payload config.

```ts
// payload.config.ts
import { buildConfig } from 'payload'
import payloadOpenAPISpec from 'payload-openapi-spec'

export default buildConfig({
  plugins: [
    payloadOpenAPISpec({
      info: { title: 'My API', version: '1.0.0' },
    }),
  ],
  collections: [/* ... */],
})
```

This registers a `GET /openapi.json` endpoint that returns an OpenAPI 3.1 document. Collections and globals not wrapped with `withSpec()` / `withGlobalSpec()` are invisible to it.

### Plugin options

```ts
interface PluginOptions {
  /**
   * Set to false to disable the plugin entirely.
   * Useful for test environments or feature flags.
   * Default: true (plugin is active).
   */
  enabled?: boolean

  /**
   * Path at which the spec JSON is served.
   * Default: '/openapi.json'
   */
  specEndpoint?: string

  /**
   * OpenAPI info object.
   */
  info?: OpenAPIV3_1.InfoObject

  /**
   * A partial OpenAPI document deep-merged over the generated spec.
   * Use for servers, tags, extra components, security scheme definitions, etc.
   */
  spec?: Partial<OpenAPIV3_1.Document>
}
```

Full example:

```ts
payloadOpenAPISpec({
  enabled: process.env.EXPOSE_API_SPEC === 'true',
  specEndpoint: '/docs/openapi.json',
  info: {
    title: 'Acme API',
    version: '2.1.0',
    description: 'Public-facing API for Acme Corp.',
    contact: { name: 'API Support', email: 'api@acme.com' },
    license: { name: 'MIT' },
  },
  spec: {
    servers: [
      { url: 'https://api.acme.com',      description: 'Production' },
      { url: 'https://staging.acme.com',  description: 'Staging' },
    ],
    tags: [
      { name: 'Posts',    description: 'Blog articles' },
      { name: 'Products', description: 'Product catalogue' },
    ],
  },
})
```

---

## Spec caching

The spec is generated once per process and cached in memory. In `NODE_ENV=development` the cache is bypassed so every request regenerates the spec, picking up any config changes on the next hot-reload cycle.

If you need to invalidate the cache manually (e.g. in tests):

```ts
import { invalidateSpecCache } from 'payload-openapi-spec'

invalidateSpecCache()
```

---

## Opting in a collection

Wrap your collection config with `withSpec()` before exporting it.

```ts
// collections/Posts.ts
import { withSpec } from 'payload-openapi-spec'
import type { CollectionConfig } from 'payload'

const Posts: CollectionConfig = withSpec(
  {
    slug: 'posts',
    fields: [
      { name: 'title', type: 'text', required: true },
      { name: 'body',  type: 'richText' },
      { name: 'publishedAt', type: 'date' },
    ],
  },
)

export default Posts
```

`withSpec` returns the same `CollectionConfig` object it received — it only adds a `__openapi` marker in `collection.custom` that the spec generator reads at runtime. Nothing is persisted to the database.

With no second argument, every available endpoint for this collection is included. For a standard collection that means `list`, `findById`, `create`, `update`, and `delete`.

### Restricting endpoints at the collection level

Pass a second argument to control which endpoints appear:

```ts
import { withSpec, readOnly } from 'payload-openapi-spec'

const Posts = withSpec(
  { slug: 'posts', fields: [] },
  { endpoints: readOnly() },  // only list + findById
)
```

See [filters.md](./filters.md) for all available helpers.

---

## Opting in a collection with auth

For a collection with `auth: true`, the auth endpoints (`login`, `logout`, `me`, `refreshToken`, `forgotPassword`, `resetPassword`) are included by default alongside the CRUD endpoints.

```ts
import { withSpec, excludingEndpoints } from 'payload-openapi-spec'

const Users = withSpec(
  {
    slug: 'users',
    auth: true,
    fields: [{ name: 'name', type: 'text' }],
  },
  // Expose auth but not direct data mutation through the public spec
  { endpoints: excludingEndpoints('create', 'update', 'delete') },
)
```

---

## Opting in an upload collection

For a collection with `upload: true`, the `upload` endpoint (multipart/form-data POST) is included and `create` (JSON POST) is excluded, since Payload uses the upload handler for file creation.

```ts
import { withSpec } from 'payload-openapi-spec'

const Media = withSpec({
  slug: 'media',
  upload: true,
  fields: [{ name: 'alt', type: 'text' }],
})
```

---

## Schema derivation

Schemas are derived from your Payload field definitions using Payload's own `entityToJSONSchema` and `fieldsToJSONSchema` utilities, so the spec stays in sync with your actual data model automatically. Three schemas are generated per collection:

- **`{slug}Document`** — the full read response shape
- **`{slug}CreateBody`** — the POST request body (`id`, `createdAt`, `updatedAt` excluded, required fields enforced)
- **`{slug}UpdateBody`** — the PATCH request body (all fields optional, same exclusions)

For relationship and upload fields the write body uses `{ type: 'string' }` (the ID), with a description naming the related collection.

Hidden fields (`hidden: true`) are stripped from all schemas.
