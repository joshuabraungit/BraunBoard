import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const ok = () => new Response("1.2.3.4\n5.6.7.8\n");

describe("isTor", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("assumes not when the list can't be fetched", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));
    const { isTor } = await import("../src/lib/tor");
    expect(await isTor("1.2.3.4")).toBe(false);
  });
  it("keeps the old list when an hourly refresh fails", async () => {
    const f = vi.fn().mockResolvedValueOnce(ok()).mockRejectedValue(new TypeError("fetch failed"));
    vi.stubGlobal("fetch", f);
    const { isTor } = await import("../src/lib/tor");
    expect(await isTor("1.2.3.4")).toBe(true);
    expect(await isTor("9.9.9.9")).toBe(false);
    expect(f).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(3600_001);
    expect(await isTor("1.2.3.4")).toBe(true);
    expect(f).toHaveBeenCalledTimes(2);
  });
});
