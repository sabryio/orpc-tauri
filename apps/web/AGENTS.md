# Web App

## Overview

Tauri 2 desktop application with React 19 frontend. Demonstrates type-safe RPC between TypeScript and Rust via oRPC contracts, with dual streaming support (SSE events and Tauri channels). Frontend uses TanStack Router for routing and TanStack Query for data fetching.

## Key files

| File                                    | Owns                                                  |
| --------------------------------------- | ----------------------------------------------------- |
| src/rpc/contract.ts                     | oRPC contract definitions, maps to Tauri commands     |
| src/rpc/index.ts                        | RPC client setup with TauriLink                       |
| src-tauri/                              | Rust backend (see src-tauri/AGENTS.md)                |
| src/routes/                             | TanStack Router routes with tab-based UI              |
| src/routes/-components/resource-tab.tsx | Rust resources tab (lifecycle + cancellable download) |

## Commands

```bash
# Dev (frontend only, browser)
bun dev

# Dev (desktop with Tauri)
bun desktop:dev

# Build desktop app
bun desktop:build

# Type check
bun check-types

# Generate env types
bun env:generate
```

## Conventions

- Contract defines the API surface: every Tauri command has a matching oRPC contract entry
- Contract route keys ARE the Rust command names (snake_case, verbatim) — the link derives commands from the route path; `tauri.command(...)` meta is only an explicit override
- Streaming transports: `tauri.listen()` for SSE events, `tauri.channel("on_event")` for Tauri channels (Rust param name verbatim — normalized to camelCase for IPC args)
- Stream IDs and event names generated via contract metadata (streamId, eventNames functions)
- Routes use TanStack Router file-based routing, generated in `src/routeTree.gen.ts`
- Components from `@tauri-orpc-contract/ui` package, not local duplicates
- Env validation via Varlock, types auto-generated on postinstall

## Gotchas

- SSE streaming requires unique event names per stream instance, generated via contract metadata
- Channel streaming uses Tauri's Channel type, sent as function parameter from frontend
- Contract `input(z.void())` required for commands with no input, not omitted
- TauriLink handles both unary calls and streaming via same client interface
- Rust commands return `Result<T, AppError>`, errors map to oRPC error codes via ErrorHandler
- Resource handles (`tauri.resource()` procedures) take/produce plain `{ rid: number }` (`ResourceHandleSchema`) — matches `RustResourceHandle` from orpc-tauri (brand is compile-time only); `link` is exported from `@/rpc` for `link.resource.close(handle)` demos
- Plugin-as-procedure (`tauri.command("plugin:notification|…")`): contract inputs use the PLUGIN's own parameter names (`options` for notification and dialog open/save, `port` for network, `path` for fs read commands, flat `message`/`title`/`kind`/`buttons` for dialog message — dialog's `ask` is message with `YesNo` buttons), NOT the `{ input: … }` courier; grants live in `src-tauri/capabilities/default.json` (`notification:default`, `network:allow-*`, `fs:default` plus `fs:allow-stat`, `dialog:default`); permission errors surface as ORPCError with the ACL message; registered plugins: notification, network, fs (read commands only — its write commands need the headers-plus-raw-body invoke protocol the link does not carry), dialog (demo: `plugin-tab.tsx`)
- The app consumes `@sabryio/orpc-tauri` as the workspace package (`workspace:*`) and type-checks against its built `dist` declarations — turbo `check-types` runs the link package's build first. The published npm package and the JSR mirror (`@jsr/sabryio__orpc-tauri`) ship the same compiled `dist` JS plus `.d.ts`, so either registry target also type-checks cleanly; the repo's earlier `npm:` tsconfig `paths` mappings existed only for the brief era when JSR published `src` and are gone with it

_Drafted by /audit from the repo, worth a quick human pass. Edit freely: once a line stops matching this draft, later runs treat it as curated and will flag rather than overwrite it._
