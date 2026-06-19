/**
 * unifi-ts — a fully type-safe wrapper for the official UniFi APIs.
 * Currently implements the Site Manager and Mobility applications.
 *
 * ```ts
 * import { createClient } from "unifi-ts";
 *
 * const client = createClient({ apiKey: process.env.UNIFI_API_KEY! });
 *
 * const hosts = await client["site-manager"]["v1.0.0"].listHosts({
 *   query: { pageSize: "50" },
 * });
 *
 * const device = await client.mobility["v1.0.0"].getDevice({
 *   params: { workspaceID, deviceID },
 * });
 * ```
 */
export { createClient, buildClient, UnifiApiError } from "./client";
export { defineEndpoint, manifest, LATEST } from "./manifest";
export type { Manifest } from "./manifest";
export * from "./types";
