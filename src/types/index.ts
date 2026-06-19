/**
 * unifi-ts — single source of truth.
 *
 * Every API shape is declared exactly once as a zod schema; the matching
 * TypeScript type is derived with `z.infer` and shares the schema's name
 * (value space + type space never collide). The SDK validates at runtime
 * against these schemas, so there is no separate hand-written type to drift.
 *
 * Response object schemas use `z.looseObject` so unknown / version-variant
 * fields are preserved rather than silently stripped. Request bodies use the
 * strict `z.object` so we never send fields the API does not expect.
 */
import { z } from "zod";

/* ════════════════════════════ Core transport ════════════════════════════ */

/** UniFi application APIs implemented by this wrapper. */
export type AppName = "site-manager" | "mobility";

/** HTTP verbs used across the registered endpoints. */
export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

/** Cloud environment. Staging is currently only meaningful for `mobility`. */
export type Environment = "production" | "staging";

/** A value that can be serialised into a query string. */
export type QueryValue = string | number | boolean | string[] | undefined;

/**
 * The subset of `fetch` the client actually calls. Narrower than the global
 * `typeof fetch` (no `preconnect`) so any conforming implementation — including
 * a test stub or a Node polyfill — can be injected via {@link ClientConfig}.
 */
export type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

/**
 * The universal schema bound. `z.ZodType` is covariant in both its output and
 * input parameters (declared `out`), so every concrete schema is assignable to
 * `z.ZodType<unknown>` and `.parse()` returns `unknown` — never a leaked `any`.
 */
export type Schema = z.ZodType<unknown>;

/**
 * A single registered endpoint. The four schema slots are phantom-typed via the
 * generics so the client can infer call arguments and the response from a value
 * alone. `params` / `query` / `body` are absent (`undefined`) when unused.
 */
export interface Endpoint<
  P extends Schema | undefined,
  Q extends Schema | undefined,
  B extends Schema | undefined,
  R extends Schema,
> {
  readonly app: AppName;
  readonly method: HttpMethod;
  readonly path: string;
  readonly params?: P;
  readonly query?: Q;
  readonly body?: B;
  readonly response: R;
}

/** An endpoint with its specific schemas erased — used by the runtime. */
export type AnyEndpoint = Endpoint<
  Schema | undefined,
  Schema | undefined,
  Schema | undefined,
  Schema
>;

/** The decoded response type of an endpoint. */
export type ResponseOf<E> = E extends Endpoint<infer _P, infer _Q, infer _B, infer R>
  ? z.infer<R>
  : never;

/**
 * The call arguments for an endpoint. A slot only appears when its schema is
 * present: `params` and `body` are required, `query` is optional (filters).
 */
export type RequestArgs<E> = E extends Endpoint<infer P, infer Q, infer B, infer _R>
  ? (P extends Schema ? { params: z.infer<P> } : {}) &
      (Q extends Schema ? { query?: z.infer<Q> } : {}) &
      (B extends Schema ? { body: z.infer<B> } : {})
  : never;

/** A callable operation. The argument becomes optional when nothing is required. */
export type Operation<E> = {} extends RequestArgs<E>
  ? (args?: RequestArgs<E>) => Promise<ResponseOf<E>>
  : (args: RequestArgs<E>) => Promise<ResponseOf<E>>;

/**
 * The typed client surface derived from a manifest: `client[app][version][op]`.
 * Adding a new version key to the manifest extends this automatically while
 * older versions remain fully typed and callable.
 */
export type ClientFor<M> = {
  [App in keyof M]: {
    [Version in keyof M[App]]: {
      [Op in keyof M[App][Version]]: M[App][Version][Op] extends AnyEndpoint
        ? Operation<M[App][Version][Op]>
        : never;
    };
  };
};

/** Loosely-typed request input handed to the runtime (validated by zod). */
export interface RequestInput {
  readonly params?: Record<string, string | number>;
  readonly query?: Record<string, QueryValue>;
  readonly body?: unknown;
}

/** Configuration for {@link createClient}. */
export interface ClientConfig {
  /** API key sent as the `X-API-Key` header. */
  readonly apiKey: string;
  /** Selects the default base URL. Defaults to `"production"`. */
  readonly environment?: Environment;
  /** Overrides the base URL entirely (e.g. for tests or a proxy). */
  readonly baseUrl?: string;
  /** Injectable `fetch` implementation; defaults to the global `fetch`. */
  readonly fetch?: FetchLike;
}

/** Empty body for `204 No Content` responses (the three `mobility` PUTs). */
export const NoContent = z.void();
export type NoContent = z.infer<typeof NoContent>;

/** Error body shared by both APIs (fields vary, all treated as optional). */
export const ApiErrorBody = z.looseObject({
  code: z.union([z.string(), z.number()]).optional(),
  httpStatusCode: z.number().optional(),
  message: z.string().optional(),
  traceId: z.string().optional(),
});
export type ApiErrorBody = z.infer<typeof ApiErrorBody>;

/* ═══════════════════════════ Site Manager API ═══════════════════════════ */
/* Base URL https://api.ui.com · responses wrap data in a common envelope.    */
/* Fields the spec marks "structure may vary" are typed `z.unknown()`.         */

/** Wraps Site Manager `data` in the shared `{ code, data, nextToken, ... }` envelope. */
const siteManagerEnvelope = <Data extends Schema>(data: Data) =>
  z.looseObject({
    code: z.unknown().optional(),
    httpStatusCode: z.number().optional(),
    /** Cursor for the next page, when more results exist. */
    nextToken: z.string().optional(),
    traceId: z.string().optional(),
    data,
  });

/** A console / network host registered to the cloud. */
export const Host = z.looseObject({
  id: z.string(),
  hardwareId: z.string().optional(),
  type: z.string().optional(),
  ipAddress: z.string().optional(),
  owner: z.boolean().optional(),
  isBlocked: z.boolean().optional(),
  registrationTime: z.string().optional(),
  lastConnectionStateChange: z.string().optional(),
  latestBackupTime: z.string().optional(),
  /** Permission / role payload; shape varies by deployment. */
  userData: z.unknown().optional(),
  /** Device-reported state; shape varies by UniFi version. */
  reportedState: z.unknown().optional(),
});
export type Host = z.infer<typeof Host>;

/** A managed network device beneath a host. */
export const NetworkDevice = z.looseObject({
  id: z.string(),
  mac: z.string().optional(),
  ip: z.string().optional(),
  name: z.string().optional(),
  model: z.string().optional(),
  shortname: z.string().optional(),
  productLine: z.string().optional(),
  status: z.string().optional(),
  version: z.string().optional(),
  firmwareStatus: z.string().optional(),
  updateAvailable: z.boolean().optional(),
  isConsole: z.boolean().optional(),
  isManaged: z.boolean().optional(),
  note: z.string().optional(),
  adoptionTime: z.string().optional(),
  startupTime: z.string().optional(),
  uidb: z.unknown().optional(),
});
export type NetworkDevice = z.infer<typeof NetworkDevice>;

/** Devices grouped by their owning host (the `listDevices` data item). */
export const HostDevicesEntry = z.looseObject({
  hostId: z.string(),
  hostName: z.string().optional(),
  devices: z.array(NetworkDevice).optional(),
  updatedAt: z.string().optional(),
});
export type HostDevicesEntry = z.infer<typeof HostDevicesEntry>;

/** A site visible to the API key (the `listSites` data item). */
export const Site = z.looseObject({
  siteId: z.string(),
  hostId: z.string(),
  /** Site metadata (name, timezone, …); shape varies by UniFi version. */
  meta: z.unknown().optional(),
  /** Aggregate counts / performance metrics; shape varies by UniFi version. */
  statistics: z.unknown().optional(),
  permission: z.string().optional(),
  isOwner: z.boolean().optional(),
});
export type Site = z.infer<typeof Site>;

/** One sampling period within an ISP-metrics series. */
export const IspMetricsPeriod = z.looseObject({
  metricTime: z.string().optional(),
  version: z.string().optional(),
  /** Measured values for the period; shape depends on metric type. */
  data: z.unknown().optional(),
});
export type IspMetricsPeriod = z.infer<typeof IspMetricsPeriod>;

/** ISP performance metrics for one host/site (the `isp-metrics` data item). */
export const IspMetrics = z.looseObject({
  metricType: z.string().optional(),
  hostId: z.string().optional(),
  siteId: z.string().optional(),
  periods: z.array(IspMetricsPeriod).optional(),
});
export type IspMetrics = z.infer<typeof IspMetrics>;

/** An SD-WAN configuration summary. */
export const SdWanConfig = z.looseObject({
  id: z.string(),
  name: z.string().optional(),
  type: z.string().optional(),
});
export type SdWanConfig = z.infer<typeof SdWanConfig>;

/** Generation / deployment status of an SD-WAN configuration. */
export const SdWanConfigStatus = z.looseObject({
  id: z.string(),
  fingerprint: z.string().optional(),
  generateStatus: z.string().optional(),
  lastGeneratedAt: z.string().optional(),
  updatedAt: z.string().optional(),
  hubs: z.array(z.unknown()).optional(),
  spokes: z.array(z.unknown()).optional(),
  errors: z.array(z.unknown()).optional(),
  warnings: z.array(z.unknown()).optional(),
});
export type SdWanConfigStatus = z.infer<typeof SdWanConfigStatus>;

/* ── Site Manager request schemas ── */

/** Path param `{id}`, reused by host & SD-WAN lookups. */
export const IdParam = z.object({ id: z.string() });
export type IdParam = z.infer<typeof IdParam>;

/** Path param `{type}` for ISP-metrics endpoints (e.g. `"5m"`, `"1h"`). */
export const IspMetricTypeParam = z.object({ type: z.string() });
export type IspMetricTypeParam = z.infer<typeof IspMetricTypeParam>;

/** Cursor pagination shared by `listHosts` and `listSites`. */
export const PaginationQuery = z.object({
  pageSize: z.string().optional(),
  nextToken: z.string().optional(),
});
export type PaginationQuery = z.infer<typeof PaginationQuery>;

/**
 * Query for `listDevices`. The wire key is literally `hostIds[]`, kept verbatim
 * so the request matches the spec; array values serialise as repeated params.
 */
export const ListDevicesQuery = z.object({
  "hostIds[]": z.array(z.string()).optional(),
  time: z.string().optional(),
  pageSize: z.string().optional(),
  nextToken: z.string().optional(),
});
export type ListDevicesQuery = z.infer<typeof ListDevicesQuery>;

/** Time window for `getIspMetrics`. */
export const GetIspMetricsQuery = z.object({
  beginTimestamp: z.string().optional(),
  endTimestamp: z.string().optional(),
  duration: z.string().optional(),
});
export type GetIspMetricsQuery = z.infer<typeof GetIspMetricsQuery>;

/** Body for `queryIspMetrics`. */
export const IspMetricsQueryBody = z.object({
  sites: z.array(
    z.object({
      hostId: z.string(),
      siteId: z.string(),
      beginTimestamp: z.string().optional(),
      endTimestamp: z.string().optional(),
    }),
  ),
});
export type IspMetricsQueryBody = z.infer<typeof IspMetricsQueryBody>;

/* ── Site Manager response schemas ── */

export const HostsResponse = siteManagerEnvelope(z.array(Host));
export type HostsResponse = z.infer<typeof HostsResponse>;

export const HostResponse = siteManagerEnvelope(Host);
export type HostResponse = z.infer<typeof HostResponse>;

export const DevicesResponse = siteManagerEnvelope(z.array(HostDevicesEntry));
export type DevicesResponse = z.infer<typeof DevicesResponse>;

export const IspMetricsResponse = siteManagerEnvelope(z.array(IspMetrics));
export type IspMetricsResponse = z.infer<typeof IspMetricsResponse>;

export const SdWanConfigsResponse = siteManagerEnvelope(z.array(SdWanConfig));
export type SdWanConfigsResponse = z.infer<typeof SdWanConfigsResponse>;

export const SdWanConfigResponse = siteManagerEnvelope(SdWanConfig);
export type SdWanConfigResponse = z.infer<typeof SdWanConfigResponse>;

export const SdWanConfigStatusResponse = siteManagerEnvelope(SdWanConfigStatus);
export type SdWanConfigStatusResponse = z.infer<typeof SdWanConfigStatusResponse>;

export const SitesResponse = siteManagerEnvelope(z.array(Site));
export type SitesResponse = z.infer<typeof SitesResponse>;

/* ═════════════════════════════ Mobility API ═════════════════════════════ */
/* Base URL https://api.ui.com (staging https://api.stg.ui.com).              */
/* snake_case fields, rich enums, list/single envelopes, 204 on writes.       */

/** Wraps a paginated Mobility list response. */
const mobilityList = <Item extends Schema>(item: Item) =>
  z.looseObject({
    data: z.array(item),
    total: z.number(),
    offset: z.number(),
    limit: z.number(),
    httpStatusCode: z.number(),
    traceId: z.string(),
  });

/** Wraps a single-item Mobility response. */
const mobilityItem = <Item extends Schema>(item: Item) =>
  z.looseObject({
    data: item,
    httpStatusCode: z.number(),
    traceId: z.string(),
  });

/* ── Mobility enums (declared once, reused everywhere) ── */

export const WorkspaceStatus = z.enum(["ACTIVE", "PENDING", "INACTIVE", "DECLINED"]);
export type WorkspaceStatus = z.infer<typeof WorkspaceStatus>;

export const UmrPermissionLevel = z.enum(["ALL", "VIEW_ONLY", "NONE"]);
export type UmrPermissionLevel = z.infer<typeof UmrPermissionLevel>;

export const DeviceModel = z.enum(["UMR", "UMR Industrial", "UMR Ultra"]);
export type DeviceModel = z.infer<typeof DeviceModel>;

export const DeviceState = z.enum([
  "CONNECTED",
  "DISCONNECTED",
  "ADOPTING",
  "ADOPTING_TIMEOUT",
  "DOWNLOADING",
  "UPGRADING",
  "RESTARTING",
  "FACTORY_RESET",
  "GETTING_READY",
  "RESTORING",
  "NULL",
  "DELETING",
]);
export type DeviceState = z.infer<typeof DeviceState>;

/** Active/available WAN interface (no empty member). */
export const WanInterface = z.enum(["LTE", "WAN", "WIFIWAN"]);
export type WanInterface = z.infer<typeof WanInterface>;

/** Active WAN source — like {@link WanInterface} but `""` when none connected. */
export const WanSource = z.enum(["LTE", "WAN", "WIFIWAN", ""]);
export type WanSource = z.infer<typeof WanSource>;

export const LteSignalLevel = z.enum(["NO_SIGNAL", "POOR", "FAIR", "STRONG", ""]);
export type LteSignalLevel = z.infer<typeof LteSignalLevel>;

export const DeviceMode = z.enum(["ROUTER", "WANBRIDGE", "LTEPASS"]);
export type DeviceMode = z.infer<typeof DeviceMode>;

export const TxPowerLevel = z.enum(["HIGH", "MEDIUM", "LOW", ""]);
export type TxPowerLevel = z.infer<typeof TxPowerLevel>;

export const VpnStatus = z.enum(["CONNECTING", "CONNECTED", "DISCONNECTED", "FAILED", ""]);
export type VpnStatus = z.infer<typeof VpnStatus>;

export const SubscriptionPlan = z.enum([
  "FREE_TRIAL",
  "1GB",
  "5GB",
  "20GB",
  "2GB",
  "CLOUD",
  "",
]);
export type SubscriptionPlan = z.infer<typeof SubscriptionPlan>;

export const SubscriptionStatus = z.enum(["ACTIVE", "INACTIVE", "PENDING", "FAILED"]);
export type SubscriptionStatus = z.infer<typeof SubscriptionStatus>;

export const ClientConnectionType = z.enum(["WIRED", "WIRELESS"]);
export type ClientConnectionType = z.infer<typeof ClientConnectionType>;

export const ClientConnectionStatus = z.enum(["ONLINE", "OFFLINE", "BLOCKED"]);
export type ClientConnectionStatus = z.infer<typeof ClientConnectionStatus>;

/** DHCP mode for {@link UpdateNetworkReq} (`dhcp` = enabled, `none` = disabled). */
export const DhcpMode = z.enum(["dhcp", "none"]);
export type DhcpMode = z.infer<typeof DhcpMode>;

/* ── Mobility data schemas ── */

/** A workspace (mobility cloud site) visible to the authenticated user. */
export const WorkspaceSummary = z.looseObject({
  workspace_id: z.string(),
  workspace_name: z.string(),
  is_owner: z.boolean(),
  status: WorkspaceStatus,
});
export type WorkspaceSummary = z.infer<typeof WorkspaceSummary>;

/** Mobility permission levels for an admin. */
export const AdminPermission = z.looseObject({
  umr: UmrPermissionLevel.optional(),
});
export type AdminPermission = z.infer<typeof AdminPermission>;

/** An admin of a workspace (only mobility permissions are exposed). */
export const AdminSummary = z.looseObject({
  name: z.string(),
  email: z.string(),
  status: WorkspaceStatus,
  is_owner: z.boolean(),
  /** `null` when the admin has no role bindings (e.g. pending invitation). */
  permissions: AdminPermission.nullable(),
});
export type AdminSummary = z.infer<typeof AdminSummary>;

/** Lightweight device representation returned in the device list. */
export const DeviceSummary = z.looseObject({
  id: z.string(),
  name: z.string(),
  model: DeviceModel,
  state: DeviceState,
  firmware_version: z.string(),
  mac_address: z.string(),
});
export type DeviceSummary = z.infer<typeof DeviceSummary>;

/** GPS location; omitted (not null) when no fix is available. */
export const DeviceLocation = z.looseObject({
  latitude: z.number(),
  longitude: z.number(),
  last_updated: z.number(),
});
export type DeviceLocation = z.infer<typeof DeviceLocation>;

/**
 * Full device detail. Extends {@link DeviceSummary} (its `.shape` is reused as
 * the single source) with WAN, cellular, WiFi, VPN, subscription and GPS data.
 * Every extra field is optional — the API omits absent values.
 */
export const DeviceDetail = z.looseObject({
  ...DeviceSummary.shape,
  wan_source: WanSource.optional(),
  wan_ip: z.string().optional(),
  enabled_wans: z.array(WanInterface).optional(),
  isp: z.string().optional(),
  lte_signal_level: LteSignalLevel.optional(),
  cellular_data_usage_bytes: z.number().optional(),
  cellular_data_limit_bytes: z.number().optional(),
  memory_usage_percent: z.number().optional(),
  uptime_seconds: z.number().optional(),
  client_count: z.number().optional(),
  host_address: z.string().optional(),
  poe_passthrough: z.boolean().optional(),
  device_mode: DeviceMode.optional(),
  wifi_enabled: z.boolean().optional(),
  wifi_ssid: z.string().optional(),
  tx_power_level: TxPowerLevel.optional(),
  vpn_profile_name: z.string().optional(),
  vpn_status: VpnStatus.optional(),
  firewall_rule_names: z.array(z.string()).optional(),
  routing_rule_names: z.array(z.string()).optional(),
  ddns_profile_names: z.array(z.string()).optional(),
  subscription_plan: SubscriptionPlan.optional(),
  subscription_status: SubscriptionStatus.optional(),
  location: DeviceLocation.optional(),
});
export type DeviceDetail = z.infer<typeof DeviceDetail>;

/** A client associated with a device. */
export const DeviceClient = z.looseObject({
  mac: z.string(),
  name: z.string(),
  type: ClientConnectionType,
  connection_status: ClientConnectionStatus,
  ip_address: z.string(),
  is_blocked: z.boolean(),
  /** WiFi experience score (0-100); omitted/null for wired clients. */
  wifi_experience: z.number().int().min(0).max(100).nullable().optional(),
});
export type DeviceClient = z.infer<typeof DeviceClient>;

/* ── Mobility request schemas ── */

/** Path params for workspace-scoped endpoints. */
export const WorkspaceParam = z.object({ workspaceID: z.string() });
export type WorkspaceParam = z.infer<typeof WorkspaceParam>;

/** Path params for device-scoped endpoints. */
export const DeviceParams = z.object({
  workspaceID: z.string(),
  deviceID: z.string(),
});
export type DeviceParams = z.infer<typeof DeviceParams>;

/** Offset pagination shared by the device & client lists. */
export const LimitOffsetQuery = z.object({
  limit: z.number().int().optional(),
  offset: z.number().int().optional(),
});
export type LimitOffsetQuery = z.infer<typeof LimitOffsetQuery>;

/** Body for `updateDeviceName`. */
export const UpdateDeviceNameReq = z.object({
  name: z.string().min(1).max(32),
});
export type UpdateDeviceNameReq = z.infer<typeof UpdateDeviceNameReq>;

/** Body for `updateDeviceNetwork` — partial update, only provided fields apply. */
export const UpdateNetworkReq = z.object({
  host_address: z.string().nullable().optional(),
  dhcp_mode: DhcpMode.nullable().optional(),
  dhcp_range_start: z.string().nullable().optional(),
  dhcp_range_stop: z.string().nullable().optional(),
  dhcp_lease_time: z.number().int().min(0).nullable().optional(),
});
export type UpdateNetworkReq = z.infer<typeof UpdateNetworkReq>;

/** Body for `updateDeviceWireless` — both fields required. */
export const UpdateWirelessReq = z.object({
  ssid: z.string().min(1).max(32),
  password: z.string().min(8).max(63),
});
export type UpdateWirelessReq = z.infer<typeof UpdateWirelessReq>;

/* ── Mobility response schemas ── */

export const WorkspacesResponse = mobilityList(WorkspaceSummary);
export type WorkspacesResponse = z.infer<typeof WorkspacesResponse>;

export const WorkspaceAdminsResponse = mobilityList(AdminSummary);
export type WorkspaceAdminsResponse = z.infer<typeof WorkspaceAdminsResponse>;

export const MobilityDevicesResponse = mobilityList(DeviceSummary);
export type MobilityDevicesResponse = z.infer<typeof MobilityDevicesResponse>;

export const DeviceDetailResponse = mobilityItem(DeviceDetail);
export type DeviceDetailResponse = z.infer<typeof DeviceDetailResponse>;

export const DeviceClientsResponse = mobilityList(DeviceClient);
export type DeviceClientsResponse = z.infer<typeof DeviceClientsResponse>;
