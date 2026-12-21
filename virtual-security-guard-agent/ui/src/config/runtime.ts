// SPDX-FileCopyrightText: (C) 2026 Intel Corporation
// SPDX-License-Identifier: Apache-2.0

/** Same-origin file nginx renders at container start from `VSG_VERSION`. */
export const RUNTIME_CONFIG_URL = "/config.json";

/** Allowed version text; the container entrypoint checks the same pattern. */
const VERSION = /^[A-Za-z0-9._+-]{1,32}$/;

/**
 * The version in a runtime config, or undefined when it is missing or
 * invalid (an unset `VSG_VERSION` renders an empty string). The dev server
 * answers /config.json with index.html, which is not JSON and lands here too.
 */
export function runtimeVersion(config: unknown): string | undefined {
  const v = (config as { version?: unknown } | null)?.version;
  return typeof v === "string" && VERSION.test(v) ? v : undefined;
}

/** Version from /config.json, or undefined when the file cannot be used. */
export async function fetchRuntimeVersion(): Promise<string | undefined> {
  try {
    const res = await fetch(RUNTIME_CONFIG_URL, { cache: "no-store" });
    if (!res.ok) return undefined;
    return runtimeVersion(await res.json());
  } catch {
    return undefined;
  }
}
