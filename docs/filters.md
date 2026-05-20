# Filter helpers

Filters control which endpoints appear in the spec for a given collection. Each helper returns an `EndpointFilter` — a function that receives the sanitized collection config and returns the set of endpoint names to expose. Pass one to the `endpoints` key in the `withSpec` config object.

```ts
withSpec(MyCollection, { endpoints: someFilter() })
```

If you don't pass `endpoints` at all, all available endpoints for the collection are included.

---

## Endpoint names

| Name             | HTTP   | Path                          |
| ---------------- | ------ | ----------------------------- |
| `list`           | GET    | `/api/{slug}`                 |
| `findById`       | GET    | `/api/{slug}/{id}`            |
| `create`         | POST   | `/api/{slug}`                 |
| `update`         | PATCH  | `/api/{slug}/{id}`            |
| `delete`         | DELETE | `/api/{slug}/{id}`            |
| `upload`         | POST   | `/api/{slug}` (multipart)     |
| `login`          | POST   | `/api/{slug}/login`           |
| `logout`         | POST   | `/api/{slug}/logout`          |
| `me`             | GET    | `/api/{slug}/me`              |
| `refreshToken`   | POST   | `/api/{slug}/refresh-token`   |
| `forgotPassword` | POST   | `/api/{slug}/forgot-password` |
| `resetPassword`  | POST   | `/api/{slug}/reset-password`  |

Auth endpoints (`login` … `resetPassword`) are only available on collections with `auth: true`. The `upload` endpoint is only available on collections with `upload: true`.

---

## `readOnly()`

Exposes only the two read operations: `list` and `findById`.

```ts
import { withSpec, readOnly } from 'payload-openapi-spec'

const Products = withSpec({ slug: 'products', fields: [] }, { endpoints: readOnly() })
```

Good for reference data or catalogue-style collections that consumers should only read.

---

## `publicOnly()`

Inspects the collection's Payload access functions and includes only the endpoints where the access function returns `true` without being passed a request — meaning the endpoint is genuinely unauthenticated-accessible.

```ts
import { withSpec, publicOnly } from 'payload-openapi-spec'

const Articles = withSpec(
  {
    slug: 'articles',
    access: {
      read: () => true, // public — will be included
      create: ({ req }) => !!req.user, // auth required — excluded
      update: ({ req }) => !!req.user,
      delete: ({ req }) => !!req.user,
    },
    fields: [],
  },
  { endpoints: publicOnly() },
)
// Result: only 'list' and 'findById' are included
```

This is useful when you want the spec to reflect actual public accessibility rather than manually listing endpoint names.

---

## `endpoints(...names)`

Exposes exactly the named endpoints — no more, no less.

```ts
import { withSpec, endpoints } from 'payload-openapi-spec'

const Orders = withSpec(
  { slug: 'orders', fields: [] },
  { endpoints: endpoints('list', 'findById', 'create') },
)
```

Any name not listed is excluded, regardless of what the collection supports.

---

## `excludingEndpoints(...names)`

Starts from all available endpoints for the collection and removes the ones you name.

```ts
import { withSpec, excludingEndpoints } from 'payload-openapi-spec'

// Everything except delete
const Posts = withSpec({ slug: 'posts', fields: [] }, { endpoints: excludingEndpoints('delete') })

// Remove write operations from an auth collection's public spec
const Users = withSpec(
  { slug: 'users', auth: true, fields: [] },
  { endpoints: excludingEndpoints('create', 'update', 'delete') },
)
```

The "all available" starting set accounts for the collection type: upload collections start with `upload` instead of `create`, and auth collections also include the auth endpoints.

---

## `operations(methods[])`

Exposes only the CRUD endpoints that correspond to the given HTTP methods. Useful when you think in terms of REST verbs rather than Payload endpoint names.

```ts
import { withSpec, operations } from 'payload-openapi-spec'

// GET only (list + findById)
const ReadOnlyVariant = withSpec(
  { slug: 'products', fields: [] },
  { endpoints: operations(['GET']) },
)

// GET + POST
const CreateableVariant = withSpec(
  { slug: 'leads', fields: [] },
  { endpoints: operations(['GET', 'POST']) },
)

// GET + PATCH + DELETE (no create)
const NoCreateVariant = withSpec(
  { slug: 'items', fields: [] },
  { endpoints: operations(['GET', 'PATCH', 'DELETE']) },
)
```

The mapping is: `GET → list, findById` · `POST → create` · `PATCH → update` · `DELETE → delete`. Auth and upload endpoints are not reachable through `operations()` — use `endpoints()` or `excludingEndpoints()` for those.

---

## Writing a custom filter

A filter is just a function with the signature `({ collection }) => Set<CollectionEndpointName>` (or an async version of the same). You can write one directly when the built-in helpers don't cover your case.

```ts
import type { EndpointFilter } from 'payload-openapi-spec'

// Expose read endpoints, plus create if the collection has a specific custom flag
const conditionalCreate: EndpointFilter = ({ collection }) => {
  const names: CollectionEndpointName[] = ['list', 'findById']
  if (collection.custom?.['allowPublicCreate']) {
    names.push('create')
  }
  return new Set(names)
}

const MyCollection = withSpec(
  { slug: 'things', fields: [], custom: { allowPublicCreate: true } },
  { endpoints: conditionalCreate },
)
```

Filters can also be async, which is how `publicOnly()` works internally — it calls each access function and awaits the result.
