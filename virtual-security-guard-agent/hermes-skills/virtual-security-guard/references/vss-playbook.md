<!--
SPDX-FileCopyrightText: (C) 2026 Intel Corporation
SPDX-License-Identifier: Apache-2.0
-->

# VSS search playbook

Use `mcp__vss__vss_search_video` through `tool_call`. Use an array of
call objects, not a JSON string. One search per operator request.

## Know the cameras

- Each VSS **tag** is one camera,
  e.g. `P_Lev_4_Main_Entry_ip_54`.
- "Camera" in the operator's words always means a VSS tag. "Search the X, Y,
  Z cameras" = `vss_search_video` with `tags` = the tags for X, Y and Z.
- Use the UI's matching camera hints if supplied. Otherwise call `vss_list_tags`
  with `{}` once when needed. Match on the `<location>` part, case-insensitively, and treat `_` as a
  space ("main entry" → `P_Lev_4_Main_Entry_ip_54`).
- If several tags fit ("corridor"), use all of them. If any requested place
  cannot be resolved, ask which camera to use before searching. Never widen
  the scope. Without a location constraint omit `tags` and skip tag lookup.

## Writing the search

| Situation | Call |
|---|---|
| Operator attached an image | `image=<image_url>`, no `query`. |
| Text only | `query="<visual description>"`: clothing colours, garments, carried items, posture. Drop names, times and places; those go in `tags`/`start`/`end`. |

Copy the context `limit` unchanged. Do not send defaults, score filters,
sort keys or `from_hit`. Do not search again for a question about counts,
cameras or times in existing results.

Good queries: "person in a dark blue jacket and grey trousers carrying a black
backpack", "man in a red hoodie walking". Bad: "the thief", "suspicious guy",
"John".

## Time windows

- Omit both time fields unless requested. Resolve any missing date or time
  zone with the operator before sending `start` and `end` together as
  ISO-8601 UTC (`2026-10-02T13:00:00Z`).
- VSS filters on **ingest time** (when the clip was added to VSS), not on the
  wall-clock time it was recorded. The UI warns the operator about this. If a
  windowed search returns nothing, say so and offer to search without the window.
- Clip file names often contain the recording time
  (`…-20140730-090000-chunk-011.mp4` = recorded 2014-07-30 09:00:00). You may
  mention it, but don't use it to filter.

## Reading results

- Results are best first. The UI calculates the score cutoff and shows the
  eligible clips. With hits, invite review in at most five words, no block.
- `start_s`/`end_s` bound the moment in the clip; `seek_s` is the best frame.
- `unknown_tags` not empty: explain which camera could not be matched and
  ask for a correction. Do not substitute a different tag or retry.

## Summarizing a video

- Summarize only when the operator asks, one video per call.
- Get the `video_id` from a hit, a sighting ref (`video_id@start`),
  `vss_resolve_video` (act only when `unambiguous` is true) or
  `vss_list_videos` with a camera `tag`. Never guess an id.
- Set `focus` to what the operator is searching for: a focus named in the
  request, else the run instructions' **Search subject**, else your last
  search `query`. VSS appends it to the frame-caption prompt and the
  final-summary prompts, so both describe that subject. Image-only search and
  no description → no `focus`.
- Leave `chunk_duration`, `sampling_frames`, `frame_overlap`,
  `evam_pipeline` and the audio options unset unless the operator asks.
- `final_summary: false` returns the chunk timeline (`start_s`, `end_s`,
  `caption`) and is faster.
- `completed: false` → report progress (`captioned`/`total_chunks`) and fetch
  later with `vss_get_video_summary_timeline` and the `state_id`.
- VSS captions come from a vision model. Rewrite them to follow the
  guardrails before you reply.

## Failure handling

| Symptom | Do this |
|---|---|
| Tool error / timeout | Say VSS did not answer, send no block, suggest retrying. |
| No hits | Say so; suggest one change (wider window, other cameras, simpler words). No block. |
| Image search unsupported | Say image search is not enabled; offer a text search from the operator's description. |
| Summary not finished (`completed: false`) | Say it is still running; fetch with `vss_get_video_summary_timeline` and `state_id` when asked. |
| Summarization unavailable | Check `vss_get_deployment_info`; say summarization is not enabled on this VSS. |
| No `query_id` in result | The UI reads hits from the transcript. Never fabricate a query ID. |

## Never

- Invent ids, URLs, times or scores.
- Download or play clips, extract frames, or use the terminal. The UI does this.
- Call `vss_index_video` or change VSS data unless the operator explicitly asks.
