import { describe, expect, it } from "vitest";
import { visitorAddressKey, visitorHashOf } from "../../src/usage/visitor.js";

describe("visitorAddressKey", () => {
  it.each([
    ["an IPv4 address", "203.0.113.7", "203.0.113.7"],
    ["an IPv4-mapped IPv6 address", "::ffff:203.0.113.7", "203.0.113.7"],
    ["a full IPv6 address", "2001:db8:1234:5678:9abc:def0:1:2", "2001:0db8:1234:5678::/64"],
    ["a compressed IPv6 address", "2001:db8::1", "2001:0db8:0000:0000::/64"],
    ["an IPv6 address with a zone id", "fe80::1%eth0", "fe80:0000:0000:0000::/64"],
    ["the IPv6 loopback", "::1", "0000:0000:0000:0000::/64"],
  ])("keys %s", (_label, ip, expected) => {
    expect(visitorAddressKey(ip)).toBe(expected);
  });

  it("gives every address in one IPv6 /64 the same visitor hash", () => {
    const salt = "test-salt-0123456789abcdef";
    expect(visitorHashOf(salt, "2001:db8:1:2::aaaa")).toBe(visitorHashOf(salt, "2001:db8:1:2:ffff:ffff:ffff:ffff"));
    expect(visitorHashOf(salt, "2001:db8:1:2::aaaa")).not.toBe(visitorHashOf(salt, "2001:db8:1:3::aaaa"));
    expect(visitorHashOf(salt, "::ffff:203.0.113.7")).toBe(visitorHashOf(salt, "203.0.113.7"));
  });
});
