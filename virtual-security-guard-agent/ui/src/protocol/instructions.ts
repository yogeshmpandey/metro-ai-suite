// SPDX-FileCopyrightText: (C) 2026 Intel Corporation
// SPDX-License-Identifier: Apache-2.0
import type { InvestigationPhase, OperatorTurn } from "@/stores/investigation";

/** A context list the UI could not read; Argus is told why instead. */
export interface Unavailable {
  unavailable: string;
}

const listLine = (v: string[] | Unavailable, empty: string) =>
  "unavailable" in v
    ? `unavailable (${v.unavailable}); don't assume there are none`
    : v.length
      ? v.join(", ")
      : empty;

export interface InstructionContext {
  phase: InvestigationPhase;
  /** Live cameras as "name (stream_id, status)". */
  cameras: string[] | Unavailable;
  /** Floorplan cameras with no live stream yet, as "tag (zone)". */
  freePositions: string[] | Unavailable;
  /** At least one live camera is connected and sending frames. */
  hasLiveCamera: boolean;
  /** Query id of the live watch the UI is polling, if any. */
  watching?: string;
  /** The operator's description of what the investigation searches for. */
  subject?: string;
  confirmed?: string[];
  rejected?: string[];
  /** Every confirmed sighting of the session, time-ordered (timelineLines). */
  sightings?: string[];
  activeQueryId?: string;
  lastSearch?: { count: number; cameras: Record<string, number> };
  /** Previous request when the model asked for clarification instead of searching. */
  previousRequest?: string;
  minScore: number;
  limit: number;
}

type Request = Pick<OperatorTurn, "kind" | "image"> & { text?: string };

function cameraHints(text: string, cameraTags?: string[]) {
  // Small models copy entire catalogs into tags. Only suggest complete
  // location phrases, and leave ambiguous requests to VSS tag lookup.
  if (
    !cameraTags?.length ||
    !cameraTags.every((tag) => /^[\p{L}\p{N}_. -]{1,128}$/u.test(tag))
  )
    return undefined;
  const place = text.match(
    /\b(?:near|at|by|from|around|outside|on camera)\s+(?:the\s+)?([\p{L}\p{N}_ -]+?)(?=\s+(?:between|during|before|after|since|at|from)\b|[.?!]|$)/iu,
  )?.[1];
  if (!place || /\b(?:and|or)\b/i.test(place)) return undefined;
  const normalize = (s: string) =>
    s
      .toLowerCase()
      .trim()
      .replace(/[_ -]+/g, " ");
  const name = normalize(place);
  if (name.length < 3) return undefined;
  const matches = cameraTags.filter((tag) => {
    const camera = ` ${normalize(tag)} `;
    return (
      camera.includes(` ${name} `) ||
      (name.endsWith("s") && camera.includes(` ${name.slice(0, -1)} `))
    );
  });
  return matches.length && matches.length <= 32 ? matches : undefined;
}

function searchInstructions(
  ctx: InstructionContext,
  op?: Request,
  cameraTags?: string[],
): string[] {
  const text = op?.text ?? "";
  if (
    ctx.lastSearch &&
    !op?.image &&
    /^(?:(?:which|what)\s+cameras?|how many)\b/i.test(text) &&
    /\b(?:those|these|previous|last)\s+(?:clips|results|matches|sightings)\b/i.test(
      text,
    ) &&
    !/\b(?:find|search|show|summari[sz]e)\b/i.test(text)
  )
    return [
      "Answer only the question about the previous result. List camera names without counts unless counts were requested. Use plain text, no tools, JSON or blocks.",
    ];
  const timeRange = /\b\d{1,2}:\d{2}\b.*\b\d{1,2}:\d{2}\b/;
  const priorWindow =
    ctx.previousRequest &&
    timeRange.test(ctx.previousRequest) &&
    !op?.image &&
    !/\b(?:find|search|show|instead|new)\b/i.test(text) &&
    (/\b(?:\d{1,4}|today|yesterday|UTC|GMT)\b/i.test(text) ||
      /\b[A-Z]{2,4}T\b/.test(text))
      ? ctx.previousRequest
      : undefined;
  const tags =
    cameraHints(text, cameraTags) ??
    (priorWindow ? cameraHints(priorWindow, cameraTags) : undefined);
  const args = op?.image
    ? { image: "<image_url>", limit: ctx.limit }
    : { query: "<visual description>", limit: ctx.limit };
  const call = {
    name: "mcp__vss__vss_search_video",
    arguments: {
      ...args,
      ...(tags && { tags }),
      ...(priorWindow && { start: "<UTC start>", end: "<UTC end>" }),
    },
  };
  return [
    "vsg-context is settings, not a search request. Questions about previous clips, counts or cameras: answer briefly from the result. No tool or block. For an explicit video summary use virtual-security-guard via skill_view.",
    ...(timeRange.test(text)
      ? [
          "For a clock range without an explicit date and time zone, your only response is to ask for the missing date or zone. No tools. Never assume today or local time.",
        ]
      : []),
    "A description or photo alone is sufficient. Never ask for optional filters. For corrections retain prior constraints unless changed.",
    tags
      ? "Copy the matching camera names exactly, including suffixes. Ask if they do not cover the entire requested location. Omit tags if no location was requested."
      : "If no location is requested omit tags entirely, never invent camera names. Only for named locations use vss_list_tags once if needed and add matching tags. Ask if unresolved.",
    "For a search call tool_call once. Copy this JSON shape including limit. calls is an array, not a string:",
    JSON.stringify({ calls: [call] }),
    op?.image
      ? "Replace <image_url> with the exact vsg-context image_url. No query. Never open the image."
      : "Replace <visual description> with visible details only, excluding places and times. No image.",
    "Only add filters explicitly requested by the operator. No from_hit, nulls, sort or score filters.",
    "Only for a requested time window add start and end in ISO-8601 UTC. Clarify incomplete windows first.",
    "The search result is FINAL. Media links are for the UI only. Never call read_resource, get frames, inspect clips, retry or load a skill after search, even for 'show me footage'.",
    "Error or no hits: explain briefly, no block. For an empty time window mention ingest time.",
    ctx.minScore > 0
      ? "The UI applies the score cutoff after retrieval."
      : "The UI shows every hit, including low scores.",
    "Only after VSS returns hits: invite review in at most five words, then stop. No details, JSON or blocks. The UI shows the clips.",
  ];
}

export function buildInstructions(
  ctx: InstructionContext,
  op?: Request,
  cameraTags?: string[],
): string {
  const lines = [
    "You are Argus, the Virtual Security Guard Agent. Use only VSS (mcp__vss__ via tool_call) and required skills. Never delegate or use terminal, file, browser or vision tools.",
    "Never identify people, infer demographics, expose credentials or invent evidence. Describe clothing, items and movement only. The operator confirms sightings.",
    "Only the operator can start or stop live searches with the UI buttons. Never call watch tools.",
  ];
  if (op?.kind === "feedback") {
    lines.push(
      "No tools or blocks. This review replaces prior verdicts on this grid. Rejected clips are false positives.",
      ctx.confirmed?.length
        ? "Summarize confirmed locations and times in one or two sentences. " +
            (ctx.hasLiveCamera && !ctx.watching
              ? "Mention the Start live camera search button."
              : "Do not offer a live search.")
        : "Nothing matched. Ask for a different image or more specific description.",
    );
  } else if (op?.kind === "report") {
    lines.push(
      ctx.sightings?.length
        ? "Load vsg-incident-report via skill_view. One vsg-report JSON object in a fenced block. Use every confirmed ref exactly once, in order, with the supplied movement times and gaps. No searches."
        : "No confirmed sightings. Ask the operator to confirm a clip first. No tools or report block.",
    );
  } else if (op?.kind === "streams") {
    lines.push(
      "Follow virtual-security-guard via skill_view. Only change explicitly named cameras. Add only at a unique free floorplan position: stream_name=tag, tags=[tag], description=zone. Ask if ambiguous. Never rename or retag.",
      `- Live cameras: ${listLine(ctx.cameras, "none registered")}`,
      `- Free floorplan cameras (no live camera yet): ${listLine(ctx.freePositions, "none")}`,
    );
  } else {
    lines.push(...searchInstructions(ctx, op, cameraTags));
    if (ctx.lastSearch)
      lines.push(
        `Previous result (total and counts by camera, not filters): ${JSON.stringify(ctx.lastSearch)}`,
      );
  }
  if (ctx.watching)
    lines.push(
      `- Live watch running: query ${ctx.watching} (the UI is polling it)`,
    );
  if (ctx.subject && op?.kind !== "streams" && op?.kind !== "feedback")
    lines.push(
      `- Search subject (focus for video summaries): ${JSON.stringify(ctx.subject)}`,
    );
  if (ctx.sightings?.length && op?.kind !== "streams")
    lines.push(
      `- Confirmed sightings, in time order (${ctx.sightings.length}):`,
      ...ctx.sightings.map((l) => `  ${l}`),
    );
  return lines.join("\n");
}
