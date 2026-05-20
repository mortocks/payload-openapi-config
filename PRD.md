# PRD: payload-openapi-config

## Problem Statement

PayloadCMS sites expose a large number of internal, admin-only, and auto-generated routes. Existing OpenAPI plugins for Payload (e.g. `payload-oapi`) take an opt-out approach: they walk every collection and global, generate a spec for all of them, and expect the developer to filter things down. This results in internal Payload system collections (`payload-migrations`, `payload-locked-documents`, etc.), admin-only endpoints, and auth-management routes all appearing in what is supposed to be a clean public API specification.

There is also no way to enrich the auto-generated spec with additional OpenAPI metadata — summaries, descriptions, custom response schemas, external docs — without forking the plugin. Custom endpoints defined on collections or at the root config level are ignored entirely.

Developers who want to publish a production-grade, public-facing API spec from a Payload site currently have no good solution.

## Solution

A new Payload plugin that takes a strict opt-in approach. Collections and globals only appear in the OpenAPI spec if the developer explicitly wraps them with a provided helper (`withSpec()` / `withGlobalSpec()`). Once opted in, the plugin derives as much as possible from the existing Payload configuration — routes, schemas, access rules, auth patterns — so the developer only has to provide information that Payload itself has no concept of.

The generated spec is OpenAPI 3.1, served at a configurable endpoint, and cached in-memory for the lifetime of the server process (cleared on restart/redeploy). A set of composable endpoint filter helpers covers the most common filtering patterns; for anything more complex, developers drop down to a plain function.

## User Stories

1. As a Payload developer, I want to opt specific collections into the OpenAPI spec individually, so that internal and admin-only collections never appear in my public API documentation.
2. As a Payload developer, I want to call `withSpec(myCollection)` with no further configuration and have all endpoints auto-included, so that the simplest case requires no boilerplate.
3. As a Payload developer, I want to call `withSpec(myCollection, { endpoints: readOnly() })`, so that I can expose only the GET operations for a collection without manually listing them.
4. As a Payload developer, I want to call `withSpec(myCollection, { endpoints: publicOnly() })`, so that only endpoints whose Payload access function permits unauthenticated access are included.
5. As a Payload developer, I want to call `withSpec(myCollection, { endpoints: endpoints('list', 'findById') })`, so that I can name exactly which standard operations to expose.
6. As a Payload developer, I want to call `withSpec(myCollection, { endpoints: excludingEndpoints('delete') })`, so that I can expose everything except specific operations.
7. As a Payload developer, I want to call `withSpec(myCollection, { endpoints: operations(['GET']) })`, so that I can filter by HTTP method rather than named operation.
8. As a Payload developer, I want to write my own endpoint filter function that receives the sanitized collection config, so that I can combine conditions or implement custom logic the helpers don't cover.
9. As a Payload developer, I want `withSpec()` to remain type-safe and return a valid `CollectionConfig`, so that Payload's TypeScript compilation does not produce errors in my config file.
10. As a Payload developer, I want to call `withGlobalSpec(myGlobal)` to opt a global into the spec, so that globals follow the same opt-in pattern as collections.
11. As a Payload developer, I want `withGlobalSpec()` to only offer valid global endpoint names (`find`, `update`) in its endpoint filter type, so that invalid operation names are a compile error rather than a runtime no-op.
12. As a Payload developer, I want collections with `auth: true` to automatically make auth endpoint names (`login`, `logout`, `me`, `refreshToken`, `forgotPassword`, `resetPassword`) available in the endpoint filter vocabulary when opted in with no config, so that auth APIs are discoverable.
13. As a Payload developer, I want collections with `upload: true` to make an `upload` endpoint name available in the filter vocabulary, so that file upload operations can be included or excluded explicitly.
14. As a Payload developer, I want to provide a `spec.list` object inside `withSpec()` to enrich the list operation with a custom summary and description, so that my generated spec is self-documenting without rebuilding the entire operation.
15. As a Payload developer, I want to provide any valid OpenAPI 3.1 `OperationObject` fragment under each named endpoint key in `spec`, so that I am never blocked by missing fields.
16. As a Payload developer, I want enrichment spec fragments to be deep-merged over the auto-generated operation, so that I only specify what I want to override rather than rewriting the whole operation.
17. As a Payload developer, I want to define collection-bound custom endpoints inside `withSpec()` with a path, method, and full `OperationObject`, so that non-standard routes on a collection are documented alongside the standard ones.
18. As a Payload developer, I want to define root-level custom paths directly in the plugin options `spec` object, so that endpoints not tied to any collection can appear in the spec.
19. As a Payload developer, I want the plugin to auto-detect whether each operation requires authentication by inspecting the collection's Payload access functions, so that I never have to manually declare security schemes on individual operations.
20. As a Payload developer, I want protected operations to have a JWT bearer security scheme applied automatically, so that API consumers know they need a token without me specifying it.
21. As a Payload developer, I want the spec endpoint (`/openapi.json` by default) to respond instantly on all requests after the first, so that serving the spec does not add perceptible latency to my application.
22. As a Payload developer, I want the spec to be regenerated automatically after a server restart (deploy), so that new collections or endpoint changes are reflected without any manual cache-busting step.
23. As a Payload developer, I want the cache to be bypassed in development mode, so that changes to `withSpec()` config are reflected immediately during local development without restarting.
24. As a Payload developer, I want to configure a custom path for the spec endpoint, so that I can place it at a route that fits my application's URL conventions.
25. As a Payload developer, I want to provide an `info` object (title, version, description, contact, license) at the plugin level, so that the generated spec has correct metadata.
26. As a Payload developer, I want to provide a root-level `spec` fragment in the plugin options to inject extra `servers`, `tags`, or `components` into the top-level spec object, so that I have an escape hatch for anything not coverable at the collection level.
27. As a Payload developer, I want to pass `enabled: false` to the plugin, so that I can disable spec generation in specific environments without removing the plugin configuration.
28. As an API consumer, I want the spec to accurately reflect which endpoints require authentication, so that I can correctly configure my HTTP client.
29. As an API consumer, I want schema definitions for all request bodies and responses to be derived from the actual Payload field definitions, so that the spec stays in sync with the database model automatically.
30. As an API consumer, I want upload endpoints to document `multipart/form-data` request bodies, so that I can correctly integrate file upload operations.

## Implementation Decisions

### Modules

**`withSpec()` — Collection opt-in wrapper**
A function that accepts a `CollectionConfig` and an optional config object, and returns a valid `CollectionConfig`. Stores the openapi config inside `collection.custom.__openapi` (Payload's reserved plugin storage field, typed as `Record<string, unknown>`, never persisted to the database). This is the only user-facing API for opting collections into the spec.

**`withGlobalSpec()` — Global opt-in wrapper**
Identical pattern to `withSpec()` but for `GlobalConfig`. Exposes only valid global endpoint names (`find`, `update`) in the endpoint filter type, enforced at the TypeScript level.

**Endpoint filter helpers**
A set of pure, exported functions that return an `EndpointFilter` value:
- `readOnly()` — includes only GET-method operations
- `publicOnly()` — includes only operations whose Payload access function returns `true` without a user (using the access proxy pattern)
- `endpoints(...names)` — explicit named allowlist
- `excludingEndpoints(...names)` — explicit named denylist
- `operations([...methods])` — filter by HTTP method string

Each helper returns a value that is also what the raw function form of `endpoints` accepts, so helpers and custom functions are interchangeable.

**Access detector**
An internal utility that determines whether a given Payload access function permits unauthenticated access. Calls the access function with a `Proxy`-based fake `AccessArgs` object that throws if `req` is accessed, interpreting that throw as "requires auth". This utility is used both by `publicOnly()` and by the automatic security scheme assignment in the spec generator. Must be written from scratch (not copied from `payload-oapi`).

**Schema builder**
An internal module that wraps Payload's `entityToJSONSchema` utility to produce OpenAPI 3.1 schema objects for collections and globals. Responsible for: generating document schemas, request body schemas (POST and PATCH variants), query operation schemas (filter parameters), and handling the `interfaceName` stripping workaround. Handles auth collection extra fields and upload collection `filename`/`mimeType`/`filesize` fields.

**Spec generator**
The core orchestration module. At spec generation time it:
1. Reads `req.payload.collections` and `req.payload.globals`
2. Filters to only those with `custom.__openapi` set
3. Runs endpoint filters (which may be async due to `publicOnly()`)
4. Generates path items and components for each opted-in collection/global
5. Applies deep merge of user-provided spec fragments over the generated base
6. Resolves `$ref` targets from Payload's JSON Schema `#/definitions/` format to OpenAPI `#/components/schemas/` format
7. Returns a complete `OpenAPIV3_1.Document`

**In-memory cache**
A module-level singleton. Stores the generated spec after first generation. Exposes `get()`, `set()`, and `invalidate()`. In development (detected via `process.env.NODE_ENV`), `get()` always returns `null` (bypassing the cache).

**Payload plugin factory**
The default export. Accepts plugin options (`info`, `specEndpoint`, `enabled`, `spec`). Returns a Payload `Plugin` function that registers a GET endpoint at `specEndpoint`. The handler checks the cache, generates if needed, and returns the spec as JSON.

### Key architectural decisions

- **Payload config is the source of truth.** Routes are derived from slugs, schemas from field definitions, security from access functions. `withSpec()` is only for things Payload has no concept of.
- **Opt-in, not opt-out.** Collections and globals not wrapped with `withSpec()` / `withGlobalSpec()` are completely invisible to the plugin.
- **`withSpec()` with no config includes everything.** The no-config form is the maximum-exposure shorthand; all filtering is explicitly opt-down from there.
- **`custom.__openapi` for discovery.** The plugin reads `collection.config.custom.__openapi` at spec generation time. This is in-memory config, not persisted to the database.
- **Deep merge strategy.** User-provided spec fragments are deep-merged over the auto-generated base at every level (operation, path item, root).
- **OpenAPI 3.1 only.** No 3.0 support. Simplifies schema generation (proper JSON Schema alignment, no `nullable` workaround).
- **No bundled UI.** The plugin serves only the JSON spec. UI (Scalar, Redoc, etc.) is the consumer's responsibility.
- **No OAuth2 password flow endpoint.** No bundled UI means no need for an in-browser auth helper endpoint.
- **All implementations written from scratch.** The MIT-licensed `payload-oapi` plugin is used for reference and inspiration only; no code is copied.

## Testing Decisions

Good tests verify external behaviour through the module's public interface and make no assertions about internal implementation details. Tests should not mock internal functions — they should pass real inputs and assert on real outputs.

**Endpoint filter helpers** — Unit tested in isolation. Each helper is a pure function (or returns a value that behaves like one). Test that `readOnly()` produces the correct named endpoint set, that `excludingEndpoints('delete')` excludes only the named operation, etc. No Payload instance required.

**Access detector** — Unit tested with hand-crafted access functions: a function that returns `true` unconditionally (public), a function that checks `req.user` (protected), and a function that throws (treated as protected). Assert the boolean result.

**Schema builder** — Unit tested with minimal synthetic `SanitizedCollectionConfig` objects. Assert that the output is a valid JSON Schema / OpenAPI schema for known field types. Snapshot tests are appropriate here since the output is deterministic and large.

**Spec generator** — Integration tested with a real (in-memory) Payload instance using a small set of test collections. Assert on the shape and content of the generated `OpenAPIV3_1.Document`: correct paths present, correct security schemes applied, correct component names, correct deep merge behaviour. Snapshot tests are appropriate for the full document output.

**`withSpec()` / `withGlobalSpec()`** — Unit tested to assert that the return value satisfies the Payload `CollectionConfig` / `GlobalConfig` type (TypeScript compile-time) and that `custom.__openapi` is populated correctly with the provided config.

**In-memory cache** — Unit tested: verify that a second call returns the cached value, that `invalidate()` causes the next call to regenerate, and that dev mode always bypasses the cache.

## Out of Scope

- OpenAPI 3.0 support
- Bundled UI viewers (Swagger UI, Scalar, Redoc, RapiDoc)
- OAuth2 password flow authentication endpoint
- Versioned API specs (multiple spec endpoints from one instance)
- Runtime / per-request dynamic spec generation based on the authenticated user
- Composable endpoint filter helpers (users drop to a raw function for complex combinations)
- Payload v2 support

## Further Notes

- The plugin is being developed locally first and will be published to npm as a public package once the API stabilises. The package structure should be npm-ready from day one (peer deps declared, clean exports).
- `payload` and `openapi-types` should be peer dependencies, not bundled.
- The `isOpenToPublic` access-detection proxy pattern is the trickiest implementation detail — it calls Payload access functions with a fake `AccessArgs` where accessing `req` throws, and interprets the throw as "requires authentication". This needs careful handling for async access functions.
- Payload's `entityToJSONSchema` is part of Payload itself (not the `payload-oapi` plugin) and can be used directly.
- The `interfaceName` stripping workaround (needed because `entityToJSONSchema` adds a reference to a non-existing schema when `interfaceName` is set) must be reimplemented independently.
- Label internationalisation: Payload collection and global labels can be strings, functions, or `Record<string, string>` (i18n map). The naming utilities must handle all three cases; falling back to `slug` for the function form is acceptable.
