# Transformer visualization regression

[简体中文](README.zh-CN.md)

[before.json](before.json) is the original standalone Experience artifact. [after.json](after.json) is the compact revision of the same page. Both contain the program, default view state and calculations. They require no Workspace, external resources or persisted user state.

1. From the repository root, run `npm ci` and `npx vite --host 127.0.0.1`.
2. Open `/test/e2e/experience-calculation-input.html?layout=before` on the Vite origin. Set the viewport to 390 CSS px and scroll to Model configuration. The sliders and choices stack vertically, and several related blocks are separated by large gaps.
3. Open the same path with `?layout=after`. The sliders sit side by side and the choices share the next row. The Multi-Head Attention diagram and its metrics fit closer together.
4. Set Encoder layers from 6 to 7. The diagram updates its encoder label while the figure stays visible and the page keeps its scroll position and input focus. The original transient rendering bug can be reproduced with the original renderer before the fix. This replay uses the renderer of the checked-out commit for both artifacts.

For an automated replay, run the calculation-input browser scenario documented in [Testing](../../../docs/TESTING.md). The capture regression also checks the original and compact artifacts at the same viewport.
