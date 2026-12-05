# README layout review

Both READMEs open with a localized silent preview. The first frame shows six examples. The preview links to the 25-second Hero demo and is followed by the install command. Six capability loops appear in pairs on desktop and one per row on narrow screens. A separate wide loop shows an agent updating a saved order. The full showcases contain all twelve examples.

## Render check

The review used local Pandoc GFM output with the README's actual image files and a GitHub-like content column in Chromium. The first two-column table yielded 152 px-wide previews at a 390 px viewport. Aligned single-card tables increased each preview to 330 px while preserving 336 px-wide paired previews on desktop. The Markdown uses native links, images and HTML alignment. The GitHub-hosted render could not be checked from this environment because both github.com and api.github.com failed DNS resolution.

## Measurements

Browser run with local media, an empty cache, two viewport sizes and a 16 px outer margin. Transfer sizes are encoded image bodies for a complete document. Linked MP4s load when followed.

| Page             | Inline images | Image data | 390 px viewport          | 1280 px viewport                            |
| ---------------- | ------------: | ---------: | ------------------------ | ------------------------------------------- |
| English README   |             8 |    5.46 MB | 330 px card, one per row | 336 px cards, two per row                   |
| Chinese README   |             8 |    5.34 MB | 330 px card, one per row | 336 px cards, two per row                   |
| English showcase |            12 |   11.04 MB | 358 px previews          | 560 px capabilities, 800 px platform scenes |
| Chinese showcase |            12 |   10.71 MB | 358 px previews          | 560 px capabilities, 800 px platform scenes |

All 8 language/viewport checks loaded the images and resolved the in-page installation and agent links. Network throughput, image proxies and GitHub caching will affect hosted timings.

The independent HTML player also passed at 390 and 1280 px: twelve videos, thirty-six format links, correct document language after switching and navigating Back, zero horizontal overflow, and paused playback with reduced motion enabled.
