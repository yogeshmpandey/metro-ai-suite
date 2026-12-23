// SPDX-FileCopyrightText: (C) 2026 Intel Corporation
// SPDX-License-Identifier: Apache-2.0

import { toast } from "sonner";
import { z } from "zod";

/** Same-origin public settings rendered at container start. */
export const RUNTIME_CONFIG_URL = "/config.json";

const effort = z.enum([
  "default",
  "none",
  "minimal",
  "low",
  "medium",
  "high",
  "xhigh",
  "max",
  "ultra",
]);
export type ReasoningEffort = Exclude<z.infer<typeof effort>, "default">;

export const reasoningEfforts = z.object({
  search: effort.default("default"),
  feedback: effort.default("none"),
  report: effort.default("default"),
  streams: effort.default("default"),
});

/** Allowed version text; the container entrypoint checks the same pattern. */
const VERSION = /^[A-Za-z0-9._+-]{1,32}$/;

/**
 * The version in a runtime config, or undefined when it is missing or
 * invalid (an unset `VSG_VERSION` renders an empty string).
 */
export function runtimeVersion(config: unknown): string | undefined {
  const v = (config as { version?: unknown } | null)?.version;
  return typeof v === "string" && VERSION.test(v) ? v : undefined;
}

async function fetchRuntimeConfig() {
  try {
    const res = await fetch(RUNTIME_CONFIG_URL, {
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) throw new Error("Runtime configuration unavailable");
    const config = z
      .object({
        version: z.unknown().optional(),
        reasoningEffort: reasoningEfforts.prefault({}),
      })
      .parse(await res.json());
    return {
      version: runtimeVersion(config),
      reasoningEffort: config.reasoningEffort,
    };
  } catch {
    toast.warning(
      "Couldn't load console settings. Using the built-in defaults.",
    );
    return { version: undefined, reasoningEffort: reasoningEfforts.parse({}) };
  }
}

// The footer and the first run share one request, even if they start together.
let runtime: ReturnType<typeof fetchRuntimeConfig> | undefined;
export function loadRuntimeConfig() {
  return (runtime ??= fetchRuntimeConfig());
}
