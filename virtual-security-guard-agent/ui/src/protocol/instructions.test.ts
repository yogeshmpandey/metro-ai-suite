// SPDX-FileCopyrightText: (C) 2026 Intel Corporation
// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from "vitest";
import { buildInstructions, type InstructionContext } from "./instructions";

const base: InstructionContext = {
  phase: "idle",
  cameras: [],
  freePositions: [],
  hasLiveCamera: false,
  minScore: 0.6,
  limit: 16,
};

describe("buildInstructions", () => {
  it("passes the search subject as the video-summary focus", () => {
    const text = buildInstructions({
      ...base,
      subject: "person in a blue jacket",
    });
    expect(text).toContain(
      '- Search subject (focus for video summaries): "person in a blue jacket"',
    );
  });

  it("omits the subject line when there is no description", () => {
    expect(buildInstructions(base)).not.toContain("- Search subject");
  });

  it("says when cameras or the floorplan could not be read", () => {
    const text = buildInstructions(
      {
        ...base,
        cameras: { unavailable: "camera status unavailable: 502" },
        freePositions: { unavailable: "HTTP 404" },
      },
      { kind: "streams" },
    );
    expect(text).toContain(
      "- Live cameras: unavailable (camera status unavailable: 502)",
    );
    expect(text).toContain(
      "cameras (no live camera yet): unavailable (HTTP 404)",
    );
  });

  it("supplies a single minimal text call without camera or score defaults", () => {
    const text = buildInstructions({
      ...base,
      freePositions: ["Unused lobby"],
      limit: 12,
    });
    const example = text.split("\n").find((s) => s.startsWith('{"calls"'));
    expect(JSON.parse(example!)).toEqual({
      calls: [
        {
          name: "mcp__vss__vss_search_video",
          arguments: { query: "<visual description>", limit: 12 },
        },
      ],
    });
    expect(text).not.toContain("vsg-matches");
    expect(text).not.toContain("Unused lobby");
  });

  it("uses the image instead of a query for a crop", () => {
    const text = buildInstructions(base, {
      kind: "search",
      image: { imageUrl: "photo", previewUrl: "preview" },
    });

    const example = text.split("\n").find((s) => s.startsWith('{"calls"'));
    expect(JSON.parse(example!).calls[0].arguments).toEqual({
      image: "<image_url>",
      limit: 16,
    });
  });

  it("suggests only cameras matching a whole requested location", () => {
    const search = { kind: "search", text: "Near the lifts" } as const;
    const text = buildInstructions(base, search, [
      "West_Lift",
      "Gate_2",
      "lift_foyer",
    ]);
    expect(text).not.toContain("Gate_2");
    expect(text).not.toContain("vss_list_tags");
    const example = text.split("\n").find((s) => s.startsWith('{"calls"'));
    expect(JSON.parse(example!).calls[0].arguments.tags).toEqual([
      "West_Lift",
      "lift_foyer",
    ]);
    const invalid = buildInstructions(base, search, ["West_Lift", "x\nbad"]);
    expect(invalid).toContain("vss_list_tags");
    expect(invalid).not.toContain("West_Lift");
    const plain = buildInstructions(
      base,
      { kind: "search", text: "A blue jacket" },
      ["West_Lift"],
    );
    expect(plain).not.toContain("West_Lift");
    expect(plain).not.toContain('"tags":');
    const clarified = buildInstructions(
      {
        ...base,
        previousRequest: "Near the main entry between 14:00 and 15:00.",
      },
      { kind: "search", text: "Yesterday, UTC." },
      ["Main_Entry", "Side_Entry"],
    );
    expect(clarified).toContain("Main_Entry");
    expect(clarified).not.toContain("Side_Entry");
    expect(clarified).toContain('"<UTC start>"');
  });

  it("does not show search examples for questions about previous clips", () => {
    const ctx = { ...base, lastSearch: { count: 2, cameras: { Lobby: 2 } } };
    const text = buildInstructions(ctx, {
      kind: "search",
      text: "Which cameras were those clips from?",
    });
    expect(text).toContain('"Lobby":2');
    expect(text).not.toMatch(/vss_search_video|vsg-matches/);
  });

  it("requests only a receipt on review and keeps the timeline for later turns", () => {
    const ctx = {
      ...base,
      hasLiveCamera: true,
      confirmed: ["m1"],
      rejected: ["m2"],
      sightings: ["Lobby (ref a@2)"],
    };
    const feedback = buildInstructions(ctx, { kind: "feedback" });
    expect(feedback).toContain('Reply only "Review recorded."');
    expect(feedback).toContain("No tools");
    expect(feedback).not.toMatch(
      /Start live camera search|Summarize|Lobby|vss_search_video|vsg-matches/,
    );
    expect(
      buildInstructions({ ...ctx, confirmed: [] }, { kind: "feedback" }),
    ).toContain('Reply only "No sightings confirmed."');
    expect(buildInstructions(ctx, { kind: "search" })).toContain(
      "Lobby (ref a@2)",
    );
  });

  it("does not prime reports with search calls or match blocks", () => {
    const empty = buildInstructions(base, { kind: "report" });
    expect(empty).not.toContain("vsg-incident-report");
    const report = buildInstructions(
      { ...base, sightings: ["Lobby (ref a@2)"] },
      { kind: "report" },
    );
    expect(report).toContain("vsg-incident-report");
    expect(report).toContain("Lobby (ref a@2)");
    for (const text of [report, empty]) {
      expect(text).not.toMatch(/vss_search_video|vsg-matches/);
    }
  });
});
