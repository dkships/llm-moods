import { describe, expect, it } from "vitest";
import { assertRunText, isPng, type UpstreamRunText } from "../../scripts/ship-sense-derive";

const run = (extra: Partial<UpstreamRunText> = {}): UpstreamRunText => ({
  run_id: "2026-12-18-v4.12",
  version: "v4.12",
  run_date: "2026-12-18",
  updated: null,
  models: [{ name: "mistral-large-4-oct", label: "Mistral Large 4 (Oct 29)", bench_version: "v4.12" }],
  ...extra,
});

describe("assertRunText", () => {
  it("accepts current and early ledger formats", () => {
    expect(() => assertRunText(run())).not.toThrow();
    expect(() => assertRunText(run({ run_id: "2026-07-10", version: "v3.0" }))).not.toThrow();
  });

  it.each([
    ["a line break in run_id", { run_id: "2026-12-18\nexport {}" }],
    ["a line break in version", { version: "v4.12\nx" }],
    ["a path in version", { version: "../../other" }],
    ["a trailing line break in run_date", { run_date: "2026-12-18\n" }],
    ["a missing version", { version: undefined }],
    ["markup in a label", { models: [{ name: "a", label: "<b>A</b>" }] }],
    ["a mention in a label", { models: [{ name: "a", label: "A @someone" }] }],
    ["a line break in a label", { models: [{ name: "a", label: "A\nB" }] }],
  ] as [string, Partial<UpstreamRunText>][])("rejects %s", (_name, extra) => {
    expect(() => assertRunText(run(extra))).toThrow(/unexpected format/);
  });
});

describe("isPng", () => {
  it("checks the file signature", () => {
    expect(isPng(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))).toBe(true);
    expect(isPng(new TextEncoder().encode("<svg onload=x>"))).toBe(false);
    expect(isPng(new Uint8Array())).toBe(false);
  });
});
