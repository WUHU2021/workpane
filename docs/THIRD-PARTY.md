# Third-party distribution

[简体中文](zh-CN/THIRD-PARTY.md)

The project's MIT license covers original Workpane material. The npm manifest and lockfile identify external packages and their exact upstream archives and integrity hashes. Preserve upstream notices. The public source ZIP includes the lockfile and build scripts. It excludes installed dependencies, browser binaries and built frontend files.

## Browser and container builds

`npm run build` writes `dist/static/third-party/NOTICES.txt` and `packages.json` from the packages actually installed. The installer retains package notices. PDF.js includes component notices for its WASM, CMaps, ICC profiles and fonts. The Apache-licensed PDF.js source is distinct from third-party resources it redistributes. The PDF Liberation fonts carry the GPL with an embedding exception. The generated inventory also covers KaTeX and the QuickJS WASM packages. The OpenUI patch is in the Workpane source. See [OpenUI notices](EXPERIENCE-DEPENDENCIES.md).

MPL-licensed package source remains available under the MPL. The inventory includes each version's upstream source archive. Preserve the corresponding source and tell recipients how to obtain it for a binary release. A release that distributes modified MPL files must provide the modified corresponding source as well.

The Linux image additionally contains Node, Debian packages, Chromium and system fonts. Keep Debian package copyright files and Playwright browser notices. Review binaries and font source obligations against the exact image before offering it publicly. Publish a source ZIP and a binary or container only after each has been reviewed for its actual contents.

The original `format@0.2.2` package identifies MIT through its legacy `licenses` metadata and the source header. The build retains its original author and year range in the notice.

## Inventory commands

```sh
npm ci
npm sbom --sbom-format cyclonedx > sbom.cdx.json
npm run build
```

An SBOM identifies components. License texts, copyright statements and corresponding-source instructions accompany distributed binaries.

The first review package is source-only. Container builds used for acceptance are local validation artifacts. The image release gate includes a current OS/browser scan and review of fixed and unfixed findings before any registry distribution.

The runtime image uses Debian 13 packages and the Playwright Chromium headless shell. npm, development dependencies and the full Chromium browser remain in the build environment or are omitted. The scheduled image security workflow records findings for maintenance review. Review package reachability and fixed versions before release. Severity counts are tracked independently of source releases.
