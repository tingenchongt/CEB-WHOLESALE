import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { approximateLocation, describeDevice, readLoginClient } from "./login-context.ts";

describe("login context", () => {
  it("reads host geolocation headers before the local fallback", () => {
    const headers = new Headers({
      "x-vercel-ip-city": "Floral%20Park",
      "x-vercel-ip-country-region": "NY",
      "x-vercel-ip-country": "US",
    });
    assert.equal(approximateLocation(headers, "203.0.113.10"), "Floral Park, NY, US");
  });

  it("does not block when location headers are missing", () => {
    assert.equal(approximateLocation(new Headers(), "127.0.0.1"), "Local network");
    assert.equal(approximateLocation(new Headers(), "203.0.113.10"), "Unknown");
  });

  it("describes the browser and system from the user agent", () => {
    assert.equal(
      describeDevice("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"),
      "Chrome on macOS",
    );
  });

  it("keeps a usable client record when the user agent is empty", () => {
    const client = readLoginClient(new Request("http://localhost/api/admin/login/"), "127.0.0.1");
    assert.equal(client.device, "Unknown device");
    assert.equal(client.location, "Local network");
  });
});
