// SPDX-FileCopyrightText: (C) 2026 Intel Corporation
// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from "vitest";
import type { VssHit } from "@/adapters/vss/types";
import { groupByCamera } from "./hits";

const hit = (
  id: string,
  score: number,
  cameraTag?: string,
  videoName?: string,
) =>
  ({
    matchId: id,
    rank: 1,
    videoId: `v-${id}`,
    videoName,
    cameraTag,
    startS: 0,
    endS: 1,
    seekS: 0,
    score,
  }) as VssHit;

describe("groupByCamera", () => {
  it("orders cameras by best score and hits inside a camera by score", () => {
    const groups = groupByCamera([
      hit("a", 0.5, "lobby"),
      hit("b", 0.9, "exit"),
      hit("c", 0.8, "lobby"),
      hit("d", 0.7, "exit"),
    ]);
    expect(groups.map((g) => g.camera)).toEqual(["exit", "lobby"]);
    expect(groups[0].best).toBe(0.9);
    expect(groups[1].hits.map((h) => h.matchId)).toEqual(["c", "a"]);
  });

  it("names a camera without a tag by its video, then Unknown camera", () => {
    const groups = groupByCamera([
      hit("a", 0.9, undefined, "clip.mp4"),
      hit("b", 0.8),
      hit("c", 0.7),
    ]);
    expect(groups.map((g) => g.camera)).toEqual(["clip.mp4", "Unknown camera"]);
    expect(groups[1].hits).toHaveLength(2);
  });

  it("breaks score ties by camera name and handles no hits", () => {
    expect(
      groupByCamera([hit("a", 0.5, "b"), hit("b", 0.5, "a")]).map(
        (g) => g.camera,
      ),
    ).toEqual(["a", "b"]);
    expect(groupByCamera([])).toEqual([]);
  });
});
