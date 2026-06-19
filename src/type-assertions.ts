/**
 * Compile-time proof of the SDK's type safety. Nothing here runs; the file
 * exists so `tsc --noEmit` (via `bun run typecheck`) fails if inference
 * regresses. It contains no `as` and no `any`.
 *
 * - The `Check<...>` aliases force a compile error if a derived type is wrong
 *   (`Equal` resolves to `false`, which violates `extends true`).
 * - The `@ts-expect-error` statements assert that *misuse* is rejected; if a
 *   line stops being an error, tsc flags the unused directive and the build breaks.
 */
import type { createClient } from "./client";
import type { DeviceModel, DeviceDetailResponse, HostsResponse } from "./types";

/** Invariant type equality (distinguishes `unknown`, `any`, optionality, …). */
type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
type Check<T extends true> = T;

type Client = ReturnType<typeof createClient>;
type GetDeviceResult = Awaited<ReturnType<Client["mobility"]["v1.0.0"]["getDevice"]>>;
type ListHostsResult = Awaited<ReturnType<Client["site-manager"]["v1.0.0"]["listHosts"]>>;

/* ── Response inference is exact ── */
type _DeviceResponseMatches = Check<Equal<GetDeviceResult, DeviceDetailResponse>>;
type _HostsResponseMatches = Check<Equal<ListHostsResult, HostsResponse>>;
// `data.model` narrows to the DeviceModel enum, not a bare string.
type _ModelIsEnum = Check<Equal<GetDeviceResult["data"]["model"], DeviceModel>>;

/* ── Argument requirements ── */
declare const client: Client;

// No-input and optional-query operations are callable with no argument.
void client.mobility["v1.0.0"].listWorkspaces();
void client["site-manager"]["v1.0.0"].listHosts();

// @ts-expect-error — `getHostById` requires `params`.
void client["site-manager"]["v1.0.0"].getHostById();

// @ts-expect-error — `deviceID` is required in the params.
void client.mobility["v1.0.0"].getDevice({ params: { workspaceID: "w" } });

// @ts-expect-error — `name` must be a string, not a number.
void client.mobility["v1.0.0"].updateDeviceName({ params: { workspaceID: "w", deviceID: "d" }, body: { name: 1 } });

// @ts-expect-error — unknown version key does not exist.
void client.mobility["v9.9.9"];

// @ts-expect-error — unknown operation does not exist.
void client.mobility["v1.0.0"].deleteEverything;
