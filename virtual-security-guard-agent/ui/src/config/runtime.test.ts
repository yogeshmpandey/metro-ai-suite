// SPDX-FileCopyrightText: (C) 2026 Intel Corporation
// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from "vitest";
import { runtimeVersion } from "./runtime";

describe("runtimeVersion", () => {
  it("accepts a plain version string", () => {
    expect(runtimeVersion({ version: "2026.3.0-rc1" })).toBe("2026.3.0-rc1");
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
