// SPDX-FileCopyrightText: (C) 2026 Intel Corporation
// SPDX-License-Identifier: Apache-2.0
import { afterEach, describe, expect, it, vi } from "vitest";
import { loadRuntimeConfig, reasoningEfforts, runtimeVersion } from "./runtime";

describe("runtimeVersion", () => {
  it("accepts a plain version string", () => {
    expect(runtimeVersion({ version: "2026.3.0-rc1" })).toBe("2026.3.0-rc1");
  });

  describe("runtime reasoning settings", () => {
    afterEach(() => vi.unstubAllGlobals());

    it("shares a single config read and preserves explicit feedback inheritance", async () => {
      const fetch = vi.fn().mockResolvedValue(
        Response.json({
          version: "2026.3",
          reasoningEffort: { search: "low", feedback: "default" },
        }),
      );
      vi.stubGlobal("fetch", fetch);
      const [config] = await Promise.all([
        loadRuntimeConfig(),
        loadRuntimeConfig(),
      ]);
      expect(fetch).toHaveBeenCalledTimes(1);
      expect(config).toEqual({
        version: "2026.3",
        reasoningEffort: {
          search: "low",
          feedback: "default",
          report: "default",
          streams: "default",
        },
      });
    });

    it("rejects unknown reasoning levels instead of forwarding them", () => {
      expect(reasoningEfforts.safeParse({ report: "auto" }).success).toBe(
        false,
      );
    });
  });

  it("ignores an unset, malformed or unsafe version", () => {
    expect(runtimeVersion({ version: "" })).toBeUndefined();
    expect(runtimeVersion({ version: 3 })).toBeUndefined();
    expect(runtimeVersion({ version: "<b>1</b>" })).toBeUndefined();
    expect(runtimeVersion({ version: "x".repeat(33) })).toBeUndefined();
    expect(runtimeVersion({})).toBeUndefined();
    expect(runtimeVersion(null)).toBeUndefined();
  });
});
