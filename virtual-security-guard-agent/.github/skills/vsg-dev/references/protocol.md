<!--
SPDX-FileCopyrightText: (C) 2026 Intel Corporation
SPDX-License-Identifier: Apache-2.0
-->

# VSG directive protocol (v1) - developer reference

Source of truth: `ui/src/protocol/directives.ts`. Argus-facing copy:
`hermes-skills/virtual-security-guard/references/directive-protocol.md`.

Argus replies in prose plus at most one fenced JSON block of each type. Blocks
are fenced JSON with a `vsg-` language tag. The parser
(`protocol/parser.ts`, `parseAgentText`) splits a reply into text, directive,
pending (still streaming) and invalid segments; `lenientJson` tolerates common
model mistakes (trailing commas, smart quotes).

| Block | Direction | Fields | Rendered by |
|---|---|---|---|
| `vsg-context` | UI → Argus | `image_url`, `limit`; appended to search turns (`protocol/feedback.ts`). Cameras and times come from the prompt text. | - |
| `vsg-matches` | Argus → UI | `keep`, `note`, `notes`. Hits come from the same reply's `vss_search_video` result. | `ValidationGrid` |
| `vsg-feedback` | UI → Argus | `vss_query_id`, `confirm`, `reject`; preceded by a prose summary. Unconfirmed shown matches are sent as `reject`. Only the latest grid can be sent; a repeat replaces its earlier verdicts. | operator bubble |
| `vsg-report` | Argus → UI | `title`, `preset` (`handover`, `escalation`, `brief`), `summary`, `subject`, `timeline[{ref, note}]`, `observations`, `actions`, `confidence` | `ReportCard` (editable draft and PDF) |
| `vsg-status` | Argus → UI | `phase` (`search`, `validate`, `trace`, `report`, `idle`), `message` | inline progress line |

- Ordinary searches need no match block: the grid comes from the transcript.
  With hits, ask Argus for at most five words. The console shows a fixed
  “Review possible sightings.” regardless of the length of its reply.
  If present, `{"v":1}` is enough for `vsg-matches`. Optional `keep` refs highlight
  cards but never filter hits. Refs are `m<N>`: the Nth entry of the search result (or its `match_id`).
  A video id or `video_id@start` is tolerated; unresolvable refs are ignored.
- Other `vsg-*` fences (such as the retired `vsg-track`) are dropped by the
  parser.

## Per-run instructions

`protocol/instructions.ts` selects instructions for search, review, camera
management or report. Search turns include the exact tool name, an argument
template with the actual limit, and the previous result count and per-camera
counts when available. For explicit places the composer suggests matching
names from the cached VSS catalog, not default filters. Otherwise Argus can
call `vss_list_tags` when needed. Never follow media links after a search:
the UI plays clips. Do not add tool instructions to operator text. Ordinary
search and review need no skill lookup. Feedback requests only “Review
recorded.” (or “No sightings confirmed.” for an empty `confirm`), without
tools, a route summary or a live-search offer. Camera management and video
summaries use `virtual-security-guard`. A report needs a confirmed timeline and uses
`vsg-incident-report`. When the protocol changes, update
`directives.ts`, `instructions.ts` and `hermes-skills/*` together, then
reinstall the skills.

## VSS MCP tools

Argus calls these through Hermes `tool_call` with the full name (for example
`mcp__vss__vss_list_streams`, for a Hermes server registered as `vss`):

| Tool | Use |
|---|---|
| `vss_search_video` | One `query` or `image`, plus `limit`. No score filters, sort or `from_hit`. |
| `vss_list_tags` | Map camera names to VSS tags. |
| `vss_list_streams`, `vss_add_stream`, `vss_update_stream`, `vss_remove_stream` | Manage live RTSP cameras the operator names. |

A camera is a VSS tag. For "search the X, Y and Z cameras", Argus maps each
name to tags (case-insensitive, `_` = space) and searches with those `tags`.
The composer has no camera or time pickers: cameras and time ranges come only
from the prompt text, and `vsg-context` carries just `image_url` and `limit`.
Ask before searching if a location, date or time zone is unresolved. Never
retry an empty search or silently remove constraints. Existing-result
questions use prose, not a new tool call or block.

## Run lifecycle

1. `investigation.ts` builds the input (`vsg-context` + text, or
   `vsg-feedback`) and per-run `instructions` (`protocol/instructions.ts`).
   `/config.json` supplies the per-turn `VSG_<KIND>_REASONING_EFFORT`
   (`SEARCH`, `FEEDBACK`, `REPORT`, `STREAMS`). Feedback defaults to `none`;
   the others use `default`, which omits `model_options.reasoning_effort`
   and inherits the Hermes setting.
2. `POST /hermes/v1/runs` → stream `GET /hermes/v1/runs/:id/events` (SSE) →
   text deltas and tool events update the agent turn.
3. A successful `vss_search_video` completion with `tool_call_id` triggers
   a read of `/hermes/api/sessions/:id/messages`. `groundingForRun` checks
   the prompt, call ID and tool. Never use SSE previews or discovery results.
   If persistence lags, try once more after 250 ms. Without early grounding,
   `ground()` checks at completion; a read failure offers Retry (`reground`).
   `agentSegments` uses the last valid match highlights or supplies a minimal
   grid. The operator can select clips but not submit while the run is busy.
   The same segments drive review, phase and history replay.
4. After the run the camera list is refreshed. The store never starts a live
   search; only the route card's button does (`startWatch`).

## Session sightings

`useInvestigationStore.reviews` holds each grid's working and sent verdicts,
keyed by the agent turn id; only the latest grid (`latestGridId`) can change.
`confirmedSightings` (`stores/case.ts`) walks the grids' **sent** verdicts in
turn order (a later grid's verdict on the same `segmentKey` wins), adds the
confirmed live sightings from the live timeline (`stores/liveTimeline.ts`, one
stop per sighting at its start), and sorts by `hitTime`.
`routeOf` / `useRoute()` turn that into the route. `investigation.ts` sends
the sightings on searches, follow-up questions and reports, not feedback, via
`buildInstructions({ sightings: timelineLines(...) })` as numbered lines
(`N. <ISO time> <camera> (ref video_id@start, score) ; moved from X in 3 min
05 s`). Argus uses those refs as `vsg-report.timeline[].ref`; `hitMatchesRef`
matches them to PDF rows. The PDF adds a Movement section from
`movementLegs`. Past reports are regenerated by resuming the session.

## Live search

- Started only by the operator, from the route card button. The UI uses the
  current subject (latest searched image, else latest search prompt):
  `POST /vss/manager/search` + `PATCH /vss/manager/search/:id/watch`. Argus
  never calls `vss_watch_search` or `vss_stop_watch`.
- Polls `GET /vss/manager/search/:id` every 10 s (`POLL_MS` in
  `stores/watch.ts`). Hits fold into per-camera sightings (60 s gap,
  `SIGHTING_GAP_MS`) in `stores/liveTimeline.ts`, shown as a timeline. The
  timeline is saved per Hermes session in browser storage (last 20 sessions)
  and stays read-only after the watch ends.
- Confirming a live sighting adds it to the route; there is no reject. The
  map changes only on confirm.
- Stops on operator Stop, the time limit (`watchMinutes`) or no new matches
  (`watchIdleMinutes`).
