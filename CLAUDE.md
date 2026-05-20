# payload-openapi-config

A PayloadCMS v3 plugin that generates an OpenAPI 3.1 spec from your Payload config using an opt-in model. Collections and globals only appear in the spec if explicitly wrapped with `withSpec()` / `withGlobalSpec()`. See `PRD.md` for full design decisions.

## Key concepts

- `withSpec()` / `withGlobalSpec()` — user-facing opt-in wrappers; store config in `collection.config.custom.__openapi` (in-memory only, never persisted)
- Endpoint filter helpers — pure functions (`readOnly()`, `publicOnly()`, `endpoints()`, `excludingEndpoints()`, `operations()`)
- Spec is cached in memory after first generation, cleared on process restart
- Payload config is the source of truth — routes, schemas, and security are derived from it automatically

## Testing

Use **Vitest** for all tests. Prefer unit tests for pure modules (filter helpers, access detector, schema builder, cache). Use a real in-memory Payload instance for spec generator integration tests — do not mock Payload internals.

Run tests:

```
pnpm test
```

## Before completing any task

Run `/fallow` to check for unused code, dead exports, and circular dependencies before marking work done.

## Skills worth defining

- `/run` — once a dev server is wired up, to launch the Payload dev app and inspect the live `/openapi.json` output
- `/tdd` — useful when implementing the spec generator and schema builder, which have well-defined inputs and outputs
