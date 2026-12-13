import { afterEach, expect, it, vi } from "vitest";
import { formatMoney, formatType, postJson } from "./api";
import { stubApi } from "./testApi";

afterEach(() => {
  vi.unstubAllGlobals();
});

it("formats money in US dollars", () => {
  expect(formatMoney(1250)).toBe("$1,250.00");
  expect(formatMoney(0)).toBe("$0.00");
});

it("formats claim types as words", () => {
  expect(formatType("trip_delay")).toBe("Trip delay");
  expect(formatType("baggage")).toBe("Baggage");
});

it("posts JSON and reads the reply", async () => {
  const fetchMock = stubApi({ "POST /api/claims/CLM-1/start": { ok: true } });
  expect(await postJson("/api/claims/CLM-1/start", {})).toEqual({ ok: true });
  expect(fetchMock).toHaveBeenCalledOnce();
});

it("throws on an error reply", async () => {
  stubApi({});
  await expect(postJson("/api/missing", {})).rejects.toThrow("404");
});
