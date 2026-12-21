import { describe, expect, it } from "vitest";
import { decodeHTMLEntities } from "@/lib/vibes";

describe("decodeHTMLEntities", () => {
  it("keeps emoji written as numeric entities", () => {
    expect(decodeHTMLEntities("nice &#128512; &#x1F600;")).toBe("nice \u{1F600} \u{1F600}");
  });

  it("unescapes twice-escaped text only once", () => {
    expect(decodeHTMLEntities("&amp;lt;b&amp;gt;")).toBe("&lt;b&gt;");
  });

  it("decodes common entities and leaves unknown or invalid ones alone", () => {
    expect(decodeHTMLEntities("a &amp; b &#39;c&#39; &bogus; &#99999999;")).toBe("a & b 'c' &bogus; &#99999999;");
  });
});
