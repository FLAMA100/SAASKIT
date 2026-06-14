import { cn, formatCurrency, getInitials, slugify } from "@/lib/utils";
import { describe, expect, it } from "vitest";

describe("cn", () => {
  it("joins truthy classes with a space", () => {
    expect(cn("a", "b", "c")).toBe("a b c");
  });

  it("filters out falsy values", () => {
    expect(cn("a", false, null, undefined, "b")).toBe("a b");
  });

  it("returns empty string for all-falsy input", () => {
    expect(cn(false, null, undefined)).toBe("");
  });
});

describe("slugify", () => {
  it("lowercases and replaces spaces with dashes", () => {
    expect(slugify("Hello World")).toBe("hello-world");
  });

  it("strips special characters", () => {
    expect(slugify("Acme Corp!@#$")).toBe("acme-corp");
  });

  it("collapses multiple spaces and underscores", () => {
    expect(slugify("foo___bar   baz")).toBe("foo-bar-baz");
  });

  it("trims leading and trailing dashes", () => {
    expect(slugify("  -hello-  ")).toBe("hello");
  });

  it("limits length to 60 characters", () => {
    const long = "a".repeat(100);
    expect(slugify(long).length).toBeLessThanOrEqual(60);
  });

  it("handles empty input", () => {
    expect(slugify("")).toBe("");
  });
});

describe("formatCurrency", () => {
  it("formats whole-dollar USD amounts without cents", () => {
    expect(formatCurrency(29, "USD")).toBe("$29");
  });

  it("formats fractional amounts with cents", () => {
    expect(formatCurrency(29.5, "USD")).toBe("$29.50");
  });

  it("accepts string input from Drizzle decimal", () => {
    expect(formatCurrency("99.00", "USD")).toBe("$99");
  });

  it("returns em-dash for invalid input", () => {
    expect(formatCurrency("not a number", "USD")).toBe("—");
  });
});

describe("getInitials", () => {
  it("returns two-character initials from full name", () => {
    expect(getInitials("Ndi Atia")).toBe("NA");
  });

  it("uses first two letters of single-word name", () => {
    expect(getInitials("Madonna")).toBe("MA");
  });

  it("returns ? for null or empty input", () => {
    expect(getInitials(null)).toBe("?");
    expect(getInitials(undefined)).toBe("?");
    expect(getInitials("")).toBe("?");
    expect(getInitials("   ")).toBe("?");
  });

  it("ignores middle words", () => {
    expect(getInitials("John Quincy Adams")).toBe("JA");
  });
});
