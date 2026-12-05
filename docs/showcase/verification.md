# Showcase verification · 成片与能力核验

Checks used the shipped Workpane frontend and disposable synthetic data. The capability clips and P06 reconstruct the visual interaction for clarity. P01–P05 use localized captures of the actual frontend inside animated window or device frames. The captions below describe what was exercised independently of the reconstruction.

| Cut                      | Product behavior and evidence                                                                                                                                                                                | What to look for in the film                                                                                                                                                          |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G01 · Floor plan         | Real slider replayed at 140, 150, 151 and 160 cm in both languages. Room width 300 cm minus a 60 cm rack and bench depth gives the aisle.                                                                    | Drag out and back. At an aisle below 90 cm, the dimension and status change together.                                                                                                 |
| G02 · Traffic            | The real range control feeds the same 60-day synthetic daily series as the drawn chart. Totals change from 2,564 to 9,642. Growth against the preceding equal-length period changes from +11.9% to +37.9%.   | Switch 7 → 30 days. Two paths, horizontal range, total and change move together.                                                                                                      |
| G03 · Memory model       | The Workpane SVG fixture models a 32-bit bus with four ×8 groups. Actual controls select 10, 20 and 29. Bit 20 maps to byte 2, DQ4 and a **byte-local** mask of 0x10.                                        | Follow the selected path and byte. Color indicates selection in the teaching diagram.                                                                                                 |
| G04 · Print quotes       | The release's object-comparison calculation switches eligibility on confirmed Friday delivery, freeing ¥40 of a ¥200 budget.                                                                                 | The recommendation moves between stationary suppliers. Remaining budget changes from ¥20 to ¥60.                                                                                      |
| G05 · Project tasks      | Saved real linked task IDs in a new workspace. Completing the gallery-key task changes real completion state from 1/3 to 2/3. The summary and next action are aggregates of the ordered demonstration tasks. | The check, count, progress bar and next task change. A fresh-instance transition resets the loop. No notifications sent.                                                              |
| G06 · Annotations        | Posted a short review against a synthetic Markdown revision in the local store and checked the exact text anchor and revision ID.                                                                            | Select a sentence, add the comment and click Post. A leader connects the final comment to the selected words.                                                                         |
| P01 · Multi-pane         | Invoked the real Workspace menu's side-by-side layout, opened the venue brief beside an attendance chart, and dragged the separator from 55% to 71%. Captured and checked 17 native width states.            | The divider follows the cursor and both live pane layouts reflow. Window and menu motion are composited.                                                                              |
| P02 · Mobile             | Actual touch-enabled Chromium emulation at 393 × 754 CSS px and 3× density. Recorded a 125 px page scroll and a quantity change in the localized app.                                                        | Follow the touch point and enlarged detail. Moving from 80 to 120 copies reduces the remaining budget to ¥240. The phone bezel, status bar and environmental lighting are composited. |
| P03 · Reopen on mobile   | Clicked Save on desktop. Opened the same synthetic workspace in a fresh mobile browser context and verified persisted edition 120, state version 1 and balance ¥240.                                         | The desktop grid becomes a single mobile column. Saved and reopened values agree. This demonstrates a fresh read from the same instance.                                              |
| P04 · Appearance         | Captured actual Plum/Ocean palette settings and browser-emulated system dark mode. The selected capacity stays at 120 in all three captures.                                                                 | Settings swatches change the palette, then system appearance changes to dark. The chart and input stay in place.                                                                      |
| P05 · Evidence           | Clicked the cited floor plan in a real venue brief. Workpane opened the linked synthetic original in the active pane. Checked the accessible image title in both locales.                                    | The camera follows the reference to the 1.80 m entrance dimension. The reveal depicts the application's same-pane navigation.                                                         |
| P06 · Agent continuation | Saved 48 kits as a reader, closed and reopened SQLite, then used the Experience draft/patch/commit flow for a compatible price revision. The page ID and saved quantity remained stable.                     | Agent reads the existing 48. The local price changes from ¥18 to ¥15 and the total from ¥864 to ¥720. The conversation is staged.                                                     |

## Playback and layout

The review used bilingual rendered outputs. Each localized MP4 was decoded in Chromium through a wraparound. GIF sheets sampled the actual first, interaction, result and last frames at small display sizes. The audit also inspected every decoded GIF frame for movement, checked loop metadata and compared end/start image differences. Both locales use first-frame PNG covers from the same drawings as the masters.

Review-driven edits included a visible Post click in G06, larger touch detail and cleanup of the captured browser tap highlight in P02, and a tracked scroll plus saved/reopened labels in P03. P05 has a closer drawing inspection and its GIF uses a separate palette profile for the linework. The independent player responds to reduced-motion settings and locale history navigation. See the [README layout review](layout-review.md) for viewport and network checks.

The masters use the shared Canvas drawing timeline rendered by Skia and encoded with FFmpeg. All twelve scene modules also drew both locales in Chromium. The Remotion composition entry is supplied for editing in an installed studio. Remotion Studio itself was not launched during this run. Mobile capture used Chromium device emulation on macOS; physical iPhone testing is outside these results.

Public MP4 clips in this distribution use 720p H.264 at 60 fps. The covers retain their original resolution.

## Published files

Both shown GIF sizes are decimal MB. Seam difference is the maximum of the two locales, measured as mean absolute RGB difference on a 0–255 scale after downsampling the decoded final and initial frames.

| Scene | Seconds | Frames at 60 fps | GIF MB · EN / ZH | Seam difference |
| ----- | ------: | ---------------: | ---------------: | --------------: |
| G01   |       3 |              180 |      0.27 / 0.24 |            0.06 |
| G02   |       3 |              180 |      0.50 / 0.50 |            0.07 |
| G03   |       3 |              180 |      0.23 / 0.23 |            0.07 |
| G04   |       3 |              180 |      0.19 / 0.19 |            0.03 |
| G05   |       3 |              180 |      0.47 / 0.47 |            0.45 |
| G06   |       4 |              240 |      0.53 / 0.53 |            0.32 |
| P01   |       4 |              240 |      1.19 / 1.18 |            0.16 |
| P02   |       5 |              300 |      1.71 / 1.61 |            0.14 |
| P03   |       5 |              300 |      2.60 / 2.47 |            0.14 |
| P04   |       3 |              180 |      0.95 / 0.94 |            0.18 |
| P05   |       4 |              240 |      1.67 / 1.64 |            0.09 |
| P06   |     5.5 |              330 |      0.72 / 0.71 |            0.13 |
