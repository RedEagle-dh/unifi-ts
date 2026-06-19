# unifi-ts

A fully type-safe wrapper for the official [UniFi API](https://developer.ui.com/).
Bun-only for now. Currently implements the two smallest application APIs:

- **Site Manager** (`https://api.ui.com`) — hosts, devices, sites, ISP metrics, SD-WAN configs.
- **Mobility** (`https://api.ui.com`, staging `https://api.stg.ui.com`) — workspaces, admins, devices, clients.

## Design

- **Single source of truth.** Every shape is one [zod](https://zod.dev) schema in
  [`src/types/index.ts`](src/types/index.ts); the TypeScript type is derived with
  `z.infer` and shares the schema's name. No hand-written type can drift.
- **One manifest.** Every endpoint is registered in
  [`src/manifest.ts`](src/manifest.ts) as `app → version → operation`.
- **Runtime-validated.** Requests and responses are checked against the schemas;
  a malformed response throws, a bad argument throws before hitting the network.
- **No `any`, one `as`.** The codebase contains zero `any` and a single `as` (re-typing
  the dynamically-built client as its derived type in [`src/client.ts`](src/client.ts)).
- **Versioned.** Versions live side by side. Add a `"v1.1.0"` block next to `"v1.0.0"`
  and the old version stays registered, typed and callable.

## Install

```bash
bun install
```

## Usage

```ts
import { createClient } from "unifi-ts";

const client = createClient({ apiKey: process.env.UNIFI_API_KEY! });

// Site Manager
const hosts = await client["site-manager"]["v1.0.0"].listHosts({ query: { pageSize: "50" } });
const host = await client["site-manager"]["v1.0.0"].getHostById({ params: { id: hosts.data[0]!.id } });

// Mobility
const workspaces = await client.mobility["v1.0.0"].listWorkspaces();
const device = await client.mobility["v1.0.0"].getDevice({
  params: { workspaceID: "…", deviceID: "…" },
});
//    ^ device.data.model is the `DeviceModel` enum, not a bare string

await client.mobility["v1.0.0"].updateDeviceName({
  params: { workspaceID: "…", deviceID: "…" },
  body: { name: "Branch Office Router" },
});
```

Errors are thrown as `UnifiApiError` (carrying `status`, `code`, `traceId`, `body`).
Use `environment: "staging"` (Mobility) or `baseUrl` / `fetch` in the config to override
the host or inject a transport.

### Custom / extended registries

`buildClient(registry, config)` builds a typed client from any manifest you pass —
useful for pinning, mixing versions, or extending coverage:

```ts
import { buildClient, manifest } from "unifi-ts";
const client = buildClient(manifest, { apiKey: "…" });
```

## Develop

```bash
bun run typecheck   # tsc --noEmit (strict)
bun test            # fetch-mocked behaviour + versioning tests
```

Type-level guarantees are asserted in [`src/type-assertions.ts`](src/type-assertions.ts),
which is verified by `typecheck`.
