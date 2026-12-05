# Experience dependency record

[简体中文](zh-CN/EXPERIENCE-DEPENDENCIES.md)

The renderer uses the standalone OpenUI language and React libraries. Workpane supplies authority, persistent state, bounded validation, host actions and capture; it does not call a backend AI service.

| Package                           | Pinned version | License |
| --------------------------------- | -------------- | ------- |
| @openuidev/lang-core              | 1.2.1          | MIT     |
| @openuidev/react-lang             | 1.2.1          | MIT     |
| @openuidev/intelligent-ui-library | 0.0.4          | MIT     |
| @openuidev/react-components       | 0.0.6          | MIT     |

`scripts/patch-openui.mjs` applies two narrowly checked corrections: explicit null presence in the two lang-core builds, and flattened SVG child arrays inside the existing intelligent-ui-library SVG provider. Exact package versions and original/replaced snippets are verified; a different upstream build fails rather than receiving an unchecked patch. The Workpane host also reads the upstream `bindSource` component identity inside conditional subtrees. Declared nodes retain their source names as preview targets and annotation anchors; inline components use parser-generated IDs only for the current source's preview operations. This host adapter does not change expression evaluation or introduce a general upstream renderer fork.

The package-lock integrity entries pin transitive packages. KaTeX is explicitly overridden to 0.18.2. Check the actual lockfile and distributable against current advisories for each release. See the [third-party distribution notes](THIRD-PARTY.md).

## Included OpenUI notices

The MIT License (MIT)

Copyright (c) 2011-2024 Thesys Inc.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
