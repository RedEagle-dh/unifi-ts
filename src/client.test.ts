import { test, expect, describe } from "bun:test";
import { buildClient, createClient, UnifiApiError } from "./client";
import { defineEndpoint } from "./manifest";
import type { FetchLike } from "./types";
import { z } from "zod";

/** A `fetch` stub that records calls and replies with a scripted Response. */
const stubFetch = (responder: (url: URL, init: RequestInit | undefined) => Response) => {
  const calls: { url: URL; init: RequestInit | undefined }[] = [];
  const fn: FetchLike = (input, init) => {
    const url = input instanceof URL ? input : new URL(String(input));
    calls.push({ url, init });
    return Promise.resolve(responder(url, init));
  };
  return { fn, calls };
};

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

describe("request building", () => {
  test("substitutes path params and sends the API key header", async () => {
    const { fn, calls } = stubFetch(() =>
      json({ data: { id: "abc" }, httpStatusCode: 200, traceId: "t" }),
    );
    const client = createClient({ apiKey: "secret-key", fetch: fn });

    await client["site-manager"]["v1.0.0"].getHostById({ params: { id: "abc" } });

    expect(calls).toHaveLength(1);
    expect(calls[0]!.url.toString()).toBe("https://api.ui.com/v1/hosts/abc");
    expect(new Headers(calls[0]!.init?.headers).get("X-API-Key")).toBe("secret-key");
    expect(calls[0]!.init?.method).toBe("GET");
  });

  test("serialises array query params into repeated keys", async () => {
    const { fn, calls } = stubFetch(() =>
      json({ data: [], httpStatusCode: 200, traceId: "t" }),
    );
    const client = createClient({ apiKey: "k", fetch: fn });

    await client["site-manager"]["v1.0.0"].listDevices({
      query: { "hostIds[]": ["h1", "h2"], pageSize: "10" },
    });

    const url = calls[0]!.url;
    expect(url.pathname).toBe("/v1/devices");
    expect(url.searchParams.getAll("hostIds[]")).toEqual(["h1", "h2"]);
    expect(url.searchParams.get("pageSize")).toBe("10");
  });

  test("serialises numeric limit/offset and uses the staging base URL", async () => {
    const { fn, calls } = stubFetch(() =>
      json({ data: [], total: 0, offset: 10, limit: 5, httpStatusCode: 200, traceId: "t" }),
    );
    const client = createClient({ apiKey: "k", environment: "staging", fetch: fn });

    await client.mobility["v1.0.0"].listDevices({
      params: { workspaceID: "ws1" },
      query: { limit: 5, offset: 10 },
    });

    const url = calls[0]!.url;
    expect(url.origin).toBe("https://api.stg.ui.com");
    expect(url.pathname).toBe("/v1/mobility/workspaces/ws1/devices");
    expect(url.searchParams.get("limit")).toBe("5");
    expect(url.searchParams.get("offset")).toBe("10");
  });

  test("sends a JSON body for write requests", async () => {
    const { fn, calls } = stubFetch(() => new Response(null, { status: 204 }));
    const client = createClient({ apiKey: "k", fetch: fn });

    await client.mobility["v1.0.0"].updateDeviceName({
      params: { workspaceID: "ws1", deviceID: "d1" },
      body: { name: "Branch Router" },
    });

    expect(calls[0]!.init?.method).toBe("PUT");
    expect(new Headers(calls[0]!.init?.headers).get("Content-Type")).toBe("application/json");
    expect(JSON.parse(String(calls[0]!.init?.body))).toEqual({ name: "Branch Router" });
  });
});

describe("response handling", () => {
  test("validates and returns a well-formed response", async () => {
    const device = {
      id: "550e8400-e29b-41d4-a716-446655440000",
      name: "Office Router",
      model: "UMR",
      state: "CONNECTED",
      firmware_version: "3.1.14",
      mac_address: "00:1A:2B:3C:4D:5E",
      wan_source: "LTE",
      lte_signal_level: "FAIR",
    };
    const { fn } = stubFetch(() => json({ data: device, httpStatusCode: 200, traceId: "t" }));
    const client = createClient({ apiKey: "k", fetch: fn });

    const result = await client.mobility["v1.0.0"].getDevice({
      params: { workspaceID: "ws1", deviceID: "d1" },
    });

    expect(result.data.model).toBe("UMR");
    expect(result.data.wan_source).toBe("LTE");
    expect(result.traceId).toBe("t");
  });

  test("throws when the response violates the schema", async () => {
    // `model` is a required enum; "NOT_A_MODEL" must fail validation.
    const { fn } = stubFetch(() =>
      json({
        data: { id: "d1", name: "x", model: "NOT_A_MODEL", state: "CONNECTED", firmware_version: "1", mac_address: "" },
        httpStatusCode: 200,
        traceId: "t",
      }),
    );
    const client = createClient({ apiKey: "k", fetch: fn });

    await expect(
      client.mobility["v1.0.0"].getDevice({ params: { workspaceID: "ws1", deviceID: "d1" } }),
    ).rejects.toThrow();
  });

  test("resolves to undefined for 204 responses", async () => {
    const { fn } = stubFetch(() => new Response(null, { status: 204 }));
    const client = createClient({ apiKey: "k", fetch: fn });

    const result = await client.mobility["v1.0.0"].updateDeviceWireless({
      params: { workspaceID: "ws1", deviceID: "d1" },
      body: { ssid: "MyNet", password: "supersecret" },
    });

    expect(result).toBeUndefined();
  });

  test("throws a typed UnifiApiError on non-2xx", async () => {
    const { fn } = stubFetch(() =>
      json({ code: "forbidden", httpStatusCode: 403, message: "no access", traceId: "tr-9" }, 403),
    );
    const client = createClient({ apiKey: "k", fetch: fn });

    try {
      await client.mobility["v1.0.0"].getDevice({ params: { workspaceID: "ws1", deviceID: "d1" } });
      throw new Error("expected UnifiApiError");
    } catch (error) {
      expect(error).toBeInstanceOf(UnifiApiError);
      if (error instanceof UnifiApiError) {
        expect(error.status).toBe(403);
        expect(error.code).toBe("forbidden");
        expect(error.traceId).toBe("tr-9");
        expect(error.message).toBe("no access");
        expect(error.app).toBe("mobility");
      }
    }
  });
});

describe("input validation", () => {
  test("rejects an invalid request body before sending", async () => {
    const { fn, calls } = stubFetch(() => new Response(null, { status: 204 }));
    const client = createClient({ apiKey: "k", fetch: fn });

    await expect(
      client.mobility["v1.0.0"].updateDeviceWireless({
        params: { workspaceID: "ws1", deviceID: "d1" },
        // password is shorter than the 8-char minimum.
        body: { ssid: "MyNet", password: "short" },
      }),
    ).rejects.toThrow();
    expect(calls).toHaveLength(0); // never reached the network
  });
});

describe("versioning", () => {
  test("multiple versions of an app coexist and route independently", async () => {
    // A throwaway registry where v1 and v2 of the same op differ in path.
    const localManifest = {
      demo: {
        "v1.0.0": {
          ping: defineEndpoint({
            app: "site-manager",
            method: "GET",
            path: "/v1/ping",
            response: z.object({ v: z.literal(1) }),
          }),
        },
        "v2.0.0": {
          ping: defineEndpoint({
            app: "site-manager",
            method: "GET",
            path: "/v2/ping",
            response: z.object({ v: z.literal(2) }),
          }),
        },
      },
    };

    const { fn, calls } = stubFetch((url) =>
      json({ v: url.pathname === "/v2/ping" ? 2 : 1 }),
    );
    const client = buildClient(localManifest, { apiKey: "k", fetch: fn });

    const r1 = await client.demo["v1.0.0"].ping();
    const r2 = await client.demo["v2.0.0"].ping();

    expect(r1.v).toBe(1);
    expect(r2.v).toBe(2);
    expect(calls.map((c) => c.url.pathname)).toEqual(["/v1/ping", "/v2/ping"]);
  });
});
