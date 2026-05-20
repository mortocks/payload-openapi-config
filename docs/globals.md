# Globals

Payload globals map to a pair of endpoints in the spec:

| Name     | HTTP | Path                  |
| -------- | ---- | --------------------- |
| `find`   | GET  | `/api/globals/{slug}` |
| `update` | POST | `/api/globals/{slug}` |

Both are included by default when you wrap a global with `withGlobalSpec`.

---

## Basic usage

```ts
// globals/SiteSettings.ts
import { withGlobalSpec } from 'payload-openapi-spec'
import type { GlobalConfig } from 'payload'

const SiteSettings: GlobalConfig = withGlobalSpec({
  slug: 'site-settings',
  fields: [
    { name: 'siteName', type: 'text' },
    { name: 'logoUrl', type: 'text' },
    { name: 'maintenanceMode', type: 'checkbox' },
  ],
})

export default SiteSettings
```

---

## Restricting endpoints

Pass a `GlobalEndpointFilter` to the `endpoints` key. You can write one inline or use `endpoints()` from the filters module (it accepts `GlobalEndpointName` values the same way it does collection ones).

```ts
import { withGlobalSpec } from 'payload-openapi-spec'
import type { GlobalEndpointFilter } from 'payload-openapi-spec'

// Read-only global — expose find but not update
const readOnlyGlobal: GlobalEndpointFilter = () => new Set(['find'])

const SiteSettings = withGlobalSpec(
  { slug: 'site-settings', fields: [] },
  { endpoints: readOnlyGlobal },
)
```

---

## Per-operation overrides

Same pattern as collections — use the `spec` key with `find` or `update` as the key:

```ts
const SiteSettings = withGlobalSpec(
  {
    slug: 'site-settings',
    fields: [{ name: 'siteName', type: 'text' }],
  },
  {
    spec: {
      find: {
        summary: 'Get current site settings',
        description: 'Returns the singleton site configuration object.',
        tags: ['Configuration'],
        security: [], // mark as public in the spec
      },
      update: {
        summary: 'Update site settings',
        tags: ['Configuration'],
      },
    },
  },
)
```

---

## Schema derivation

Two schemas are generated per global:

- **`{slug}GlobalDocument`** — the full read response (same shape as the Payload response)
- **`{slug}GlobalWriteBody`** — the POST request body (`id`, `createdAt`, `updatedAt` excluded, all fields optional since a partial update is valid)

The `find` endpoint's 200 response uses `oneOf: [document, null]` since a global can return `null` before it has been saved for the first time.
