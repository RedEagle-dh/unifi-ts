/**
 * Endpoint manifest — the single registry of every UniFi operation.
 *
 * Structure is `app → version → operation`, so versions live side by side:
 * adding a `"v1.1.0"` block next to `"v1.0.0"` keeps the old version registered
 * and callable (`client["site-manager"]["v1.0.0"].listHosts(...)`), while new
 * code targets the newer block. Each operation is declared with
 * {@link defineEndpoint}, which captures its method, path and schemas so the
 * client can derive call arguments and the response type from the value alone.
 */
import type { AppName, Endpoint, HttpMethod, Schema } from "./types";
import {
  DeviceClientsResponse,
  DeviceDetailResponse,
  DeviceParams,
  DevicesResponse,
  GetIspMetricsQuery,
  HostResponse,
  HostsResponse,
  IdParam,
  IspMetricsQueryBody,
  IspMetricsResponse,
  IspMetricTypeParam,
  LimitOffsetQuery,
  ListDevicesQuery,
  MobilityDevicesResponse,
  NoContent,
  PaginationQuery,
  SdWanConfigResponse,
  SdWanConfigsResponse,
  SdWanConfigStatusResponse,
  SitesResponse,
  UpdateDeviceNameReq,
  UpdateNetworkReq,
  UpdateWirelessReq,
  WorkspaceAdminsResponse,
  WorkspaceParam,
  WorkspacesResponse,
} from "./types";

/**
 * Build a precisely-typed {@link Endpoint} descriptor. Unused schema slots
 * default to `undefined`, which the type system reads as "no params/query/body".
 */
export const defineEndpoint = <
  R extends Schema,
  P extends Schema | undefined = undefined,
  Q extends Schema | undefined = undefined,
  B extends Schema | undefined = undefined,
>(spec: {
  app: AppName;
  method: HttpMethod;
  path: string;
  response: R;
  params?: P;
  query?: Q;
  body?: B;
}): Endpoint<P, Q, B, R> => ({
  app: spec.app,
  method: spec.method,
  path: spec.path,
  response: spec.response,
  params: spec.params,
  query: spec.query,
  body: spec.body,
});

/**
 * The full endpoint registry. Its inferred type (`typeof manifest`) drives the
 * typed client — no `as const` is needed because object keys are already literal
 * and {@link defineEndpoint} returns exact `Endpoint` types.
 */
export const manifest = {
  "site-manager": {
    "v1.0.0": {
      listDevices: defineEndpoint({
        app: "site-manager",
        method: "GET",
        path: "/v1/devices",
        query: ListDevicesQuery,
        response: DevicesResponse,
      }),
      listHosts: defineEndpoint({
        app: "site-manager",
        method: "GET",
        path: "/v1/hosts",
        query: PaginationQuery,
        response: HostsResponse,
      }),
      getHostById: defineEndpoint({
        app: "site-manager",
        method: "GET",
        path: "/v1/hosts/{id}",
        params: IdParam,
        response: HostResponse,
      }),
      getIspMetrics: defineEndpoint({
        app: "site-manager",
        method: "GET",
        path: "/v1/isp-metrics/{type}",
        params: IspMetricTypeParam,
        query: GetIspMetricsQuery,
        response: IspMetricsResponse,
      }),
      queryIspMetrics: defineEndpoint({
        app: "site-manager",
        method: "POST",
        path: "/v1/isp-metrics/{type}/query",
        params: IspMetricTypeParam,
        body: IspMetricsQueryBody,
        response: IspMetricsResponse,
      }),
      listSdWanConfigs: defineEndpoint({
        app: "site-manager",
        method: "GET",
        path: "/v1/sd-wan-configs",
        response: SdWanConfigsResponse,
      }),
      getSdWanConfigById: defineEndpoint({
        app: "site-manager",
        method: "GET",
        path: "/v1/sd-wan-configs/{id}",
        params: IdParam,
        response: SdWanConfigResponse,
      }),
      getSdWanConfigStatus: defineEndpoint({
        app: "site-manager",
        method: "GET",
        path: "/v1/sd-wan-configs/{id}/status",
        params: IdParam,
        response: SdWanConfigStatusResponse,
      }),
      listSites: defineEndpoint({
        app: "site-manager",
        method: "GET",
        path: "/v1/sites",
        query: PaginationQuery,
        response: SitesResponse,
      }),
    },
  },
  mobility: {
    "v1.0.0": {
      listWorkspaces: defineEndpoint({
        app: "mobility",
        method: "GET",
        path: "/v1/mobility/workspaces",
        response: WorkspacesResponse,
      }),
      listWorkspaceAdmins: defineEndpoint({
        app: "mobility",
        method: "GET",
        path: "/v1/mobility/workspaces/{workspaceID}/admins",
        params: WorkspaceParam,
        response: WorkspaceAdminsResponse,
      }),
      listDevices: defineEndpoint({
        app: "mobility",
        method: "GET",
        path: "/v1/mobility/workspaces/{workspaceID}/devices",
        params: WorkspaceParam,
        query: LimitOffsetQuery,
        response: MobilityDevicesResponse,
      }),
      getDevice: defineEndpoint({
        app: "mobility",
        method: "GET",
        path: "/v1/mobility/workspaces/{workspaceID}/devices/{deviceID}",
        params: DeviceParams,
        response: DeviceDetailResponse,
      }),
      updateDeviceName: defineEndpoint({
        app: "mobility",
        method: "PUT",
        path: "/v1/mobility/workspaces/{workspaceID}/devices/{deviceID}",
        params: DeviceParams,
        body: UpdateDeviceNameReq,
        response: NoContent,
      }),
      listDeviceClients: defineEndpoint({
        app: "mobility",
        method: "GET",
        path: "/v1/mobility/workspaces/{workspaceID}/devices/{deviceID}/clients",
        params: DeviceParams,
        query: LimitOffsetQuery,
        response: DeviceClientsResponse,
      }),
      updateDeviceNetwork: defineEndpoint({
        app: "mobility",
        method: "PUT",
        path: "/v1/mobility/workspaces/{workspaceID}/devices/{deviceID}/network",
        params: DeviceParams,
        body: UpdateNetworkReq,
        response: NoContent,
      }),
      updateDeviceWireless: defineEndpoint({
        app: "mobility",
        method: "PUT",
        path: "/v1/mobility/workspaces/{workspaceID}/devices/{deviceID}/wireless",
        params: DeviceParams,
        body: UpdateWirelessReq,
        response: NoContent,
      }),
    },
  },
};

/** Newest registered version per app — a convenience for "always latest". */
export const LATEST: { readonly "site-manager": "v1.0.0"; readonly mobility: "v1.0.0" } = {
  "site-manager": "v1.0.0",
  mobility: "v1.0.0",
};

/** The manifest's inferred shape, for deriving the typed client. */
export type Manifest = typeof manifest;
