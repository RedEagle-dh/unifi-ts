/**
 * Runtime client. Bun-only for now (relies only on the standard `fetch`/`URL`
 * Web APIs, so a Node build is a later config change, not a rewrite).
 *
 * `createClient` walks the {@link manifest} once and returns a nested object
 * mirroring `app → version → operation`. Each leaf is a function that validates
 * its input with the endpoint's zod schemas, performs the request, then
 * validates and returns the response. The one and only type assertion in the
 * codebase lives here: re-typing the dynamically-built object as the precise
 * {@link ClientFor} surface (the structure is built from the same manifest the
 * type is derived from, so the runtime shape matches the type by construction).
 */
import { manifest } from "./manifest";
import type { Manifest } from "./manifest";
import { ApiErrorBody } from "./types";
import type {
  AnyEndpoint,
  AppName,
  ClientConfig,
  ClientFor,
  HttpMethod,
  RequestInput,
} from "./types";

const PRODUCTION_URL = "https://api.ui.com";
/** Staging is currently only meaningful for the Mobility API. */
const STAGING_URL = "https://api.stg.ui.com";

/**
 * Thrown for any non-2xx response. Carries the decoded error envelope fields
 * when the body matches {@link ApiErrorBody}, plus the originating endpoint.
 */
export class UnifiApiError extends Error {
  readonly app: AppName;
  readonly method: HttpMethod;
  readonly path: string;
  readonly status: number;
  readonly code: string | number | undefined;
  readonly traceId: string | undefined;
  readonly body: unknown;

  constructor(endpoint: AnyEndpoint, status: number, body: unknown) {
    const parsed = ApiErrorBody.safeParse(body);
    const detail = parsed.success ? parsed.data : undefined;
    super(
      detail?.message ??
        `UniFi ${endpoint.app} request ${endpoint.method} ${endpoint.path} failed (HTTP ${status})`,
    );
    this.name = "UnifiApiError";
    this.app = endpoint.app;
    this.method = endpoint.method;
    this.path = endpoint.path;
    this.status = status;
    this.code = detail?.code;
    this.traceId = detail?.traceId;
    this.body = body;
  }
}

/** A manifest shape: `app → version → operation` descriptors. */
type Registry = Record<string, Record<string, Record<string, AnyEndpoint>>>;

/**
 * Build a typed client from any registry. Used by {@link createClient} with the
 * built-in {@link manifest}, but exported so a dev can drive an extended or
 * multi-version registry of their own — older versions stay callable alongside
 * newer ones because every version key becomes its own branch of the client.
 */
export const buildClient = <M extends Registry>(
  registry: M,
  config: ClientConfig,
): ClientFor<M> => {
  const baseUrl =
    config.baseUrl ?? (config.environment === "staging" ? STAGING_URL : PRODUCTION_URL);
  const doFetch = config.fetch ?? fetch;

  const exec = async (endpoint: AnyEndpoint, input: RequestInput): Promise<unknown> => {
    // Validate inputs against the endpoint's schemas (throws ZodError if invalid).
    if (endpoint.params) endpoint.params.parse(input.params);
    if (endpoint.query) endpoint.query.parse(input.query);

    // Substitute `{name}` path placeholders from the (typed) params record.
    let path = endpoint.path;
    for (const [key, value] of Object.entries(input.params ?? {})) {
      path = path.replaceAll(`{${key}}`, encodeURIComponent(String(value)));
    }

    const url = new URL(`${baseUrl}${path}`);
    for (const [key, value] of Object.entries(input.query ?? {})) {
      if (value === undefined) continue;
      if (Array.isArray(value)) {
        for (const item of value) url.searchParams.append(key, item);
      } else {
        url.searchParams.set(key, String(value));
      }
    }

    const headers: Record<string, string> = { "X-API-Key": config.apiKey };
    const init: RequestInit = { method: endpoint.method, headers };
    if (endpoint.body) {
      headers["Content-Type"] = "application/json";
      init.body = JSON.stringify(endpoint.body.parse(input.body));
    }

    const response = await doFetch(url, init);
    const text = await response.text();
    const payload: unknown = text.length > 0 ? JSON.parse(text) : undefined;

    if (!response.ok) throw new UnifiApiError(endpoint, response.status, payload);
    return endpoint.response.parse(payload);
  };

  // Mirror the registry's app → version → operation tree with bound functions.
  const root: Record<string, unknown> = {};
  for (const [app, versions] of Object.entries(registry)) {
    const versionMap: Record<string, unknown> = {};
    for (const [version, operations] of Object.entries(versions)) {
      const operationMap: Record<string, (input?: RequestInput) => Promise<unknown>> = {};
      for (const [name, endpoint] of Object.entries(operations)) {
        operationMap[name] = (input) => exec(endpoint, input ?? {});
      }
      versionMap[version] = operationMap;
    }
    root[app] = versionMap;
  }

  // The sole assertion in the codebase: the tree above was built from `registry`,
  // so it matches `ClientFor<M>` by construction.
  return root as ClientFor<M>;
};

/**
 * Create a fully-typed UniFi client from the built-in {@link manifest}. Access
 * operations as `client[app][version][operation](args)` — e.g.
 * `client["site-manager"]["v1.0.0"].listHosts({ query: { pageSize: "50" } })`.
 */
export const createClient = (config: ClientConfig): ClientFor<Manifest> =>
  buildClient(manifest, config);
