import { describe, expect, it } from "vitest";
import { botReason, botUserAgent, dottedGmail, overLimit } from "../src/lib/signin-guard";

const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36";
const person = { email: "pat.lee@gmail.com", userAgent: UA, trap: "", elapsedMs: 6000, tor: false };

describe("signin guard", () => {
  it("lets people through", () => {
    expect(botReason(person)).toBeNull();
    expect(botReason({ ...person, email: "a.b.c.smith@company.com" })).toBeNull();
    expect(dottedGmail("mary.ann.smith@gmail.com")).toBe(false);
  });
  it("stops the bot that hit us: browser name wrapped in quotes", () => {
    expect(botUserAgent(`"${UA}"`)).toBe(true);
    expect(botReason({ ...person, userAgent: `"${UA}"` })).toBe("user-agent");
  });
  it("stops the other giveaways", () => {
    expect(botReason({ ...person, trap: "x" })).toBe("trap");
    expect(botReason({ ...person, tor: true })).toBe("tor");
    expect(botReason({ ...person, email: "j.o.h.n.s@gmail.com" })).toBe("dotted-gmail");
    expect(botReason({ ...person, elapsedMs: 200 })).toBe("too-fast");
    expect(botReason({ ...person, elapsedMs: NaN })).toBe("too-fast");
  });
  it("caps requests", () => {
    expect(overLimit(0, 0)).toBe(false);
    expect(overLimit(10, 10)).toBe(true);
    expect(overLimit(0, 100)).toBe(true);
  });
});
