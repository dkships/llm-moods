import { describe, expect, it } from "vitest";

import {
  getPublicComplaintLabel,
  normalizePublicComplaintCategory,
  PUBLIC_COMPLAINT_CATEGORIES,
  PUBLIC_COMPLAINT_LABELS,
} from "@/shared/public-taxonomy";
import * as edgeTaxonomy from "../../supabase/functions/_shared/public-taxonomy";
import refusalsMerge from "../../supabase/migrations/20270101214000_refusals_merge.sql?raw";

describe("public complaint taxonomy", () => {
  it("normalizes supported aliases into public complaint categories", () => {
    expect(normalizePublicComplaintCategory("reliability")).toBe("api_reliability");
  });

  it("filters invalid complaint categories from the public UI contract", () => {
    expect(normalizePublicComplaintCategory("output_quality")).toBeNull();
    expect(normalizePublicComplaintCategory("privacy")).toBeNull();
  });

  it("returns stable human-readable labels for public complaint categories", () => {
    expect(getPublicComplaintLabel("pricing_value")).toBe("Pricing / value");
    expect(getPublicComplaintLabel("unknown_internal_category")).toBe("Other");
  });

  it("shows refusals and censorship as one complaint", () => {
    expect(normalizePublicComplaintCategory("censorship")).toBe("refusals");
    expect(getPublicComplaintLabel("censorship")).toBe("Refuses or blocks requests");
    expect(getPublicComplaintLabel("refusals")).toBe("Refuses or blocks requests");
    expect(PUBLIC_COMPLAINT_CATEGORIES).not.toContain("censorship");
  });

  it("names a decline in plain words", () => {
    expect(getPublicComplaintLabel("general_drop")).toBe("Got worse lately");
  });
});

// Three copies of one map: the site, the edge functions and the database.
describe("complaint taxonomy copies", () => {
  const edgeCategories = PUBLIC_COMPLAINT_CATEGORIES.filter((category) => category !== "other");

  it("keeps the edge-function copy in step with the site", () => {
    expect([...edgeTaxonomy.PUBLIC_COMPLAINT_CATEGORIES]).toEqual(edgeCategories);
    for (const category of [...edgeTaxonomy.PUBLIC_COMPLAINT_CATEGORIES, "censorship", "reliability"] as const) {
      expect(edgeTaxonomy.normalizePublicComplaintCategory(category)).toBe(normalizePublicComplaintCategory(category));
    }
    for (const category of edgeTaxonomy.PUBLIC_COMPLAINT_CATEGORIES) {
      expect(edgeTaxonomy.PUBLIC_COMPLAINT_LABELS[category]).toBe(PUBLIC_COMPLAINT_LABELS[category]);
    }
  });

  it("keeps the database function in step with the site", () => {
    const listed = refusalsMerge.match(/p_category IN \(([^)]*)\)/)?.[1].match(/[a-z_]+/g) ?? [];
    expect([...listed].sort()).toEqual([...edgeCategories].sort());

    const aliases = [...refusalsMerge.matchAll(/p_category = '([a-z_]+)' THEN '([a-z_]+)'/g)];
    expect(aliases).toHaveLength(2);
    for (const [, from, to] of aliases) {
      expect(normalizePublicComplaintCategory(from)).toBe(to);
    }
  });
});
