# 第三方分发说明

[English](../THIRD-PARTY.md)

Workpane 的 MIT 许可证适用于原创内容。npm 清单和锁文件记录外部软件包、精确上游归档及完整性校验。分发时保留上游声明。公开源码 ZIP 包含锁文件和构建脚本，安装依赖、浏览器和构建产物不随源码 ZIP 分发。

## 网页和容器构建

`npm run build` 按实际安装的软件包生成 `dist/static/third-party/NOTICES.txt` 与 `packages.json`。PDF.js 自带 WASM、CMap、ICC 和字体的附带声明。Apache 许可的 PDF.js 软件与它再分发的资源分别适用许可。其 Liberation 字体使用附嵌入例外的 GPL。清单还包含 KaTeX 和 QuickJS WASM，OpenUI 补丁随 Workpane 源码提供，见 [OpenUI 声明](EXPERIENCE-DEPENDENCIES.md)。

MPL 软件包源码仍按 MPL 许可。实际二进制发行时，保留对应版本源码，并向接收者说明如何取得。若修改 MPL 文件，则同时提供发行版本对应的修改源码。

Linux 容器还含 Node、Debian 软件包、Chromium 和系统字体。保留 Debian 版权文件及 Playwright 浏览器声明。公开容器前需按该镜像的实际组件核对二进制和字体的源码义务。源码 ZIP 和二进制容器分别接受发布审查。

`format@0.2.2` 的旧格式 `licenses` 元数据和源文件头均标为 MIT。生成的声明保留其作者和版权年份。

## 生成供应链清单

```sh
npm ci
npm sbom --sbom-format cyclonedx > sbom.cdx.json
npm run build
```

SBOM 用于识别组件，分发二进制时仍需附对应许可、版权声明和源码获取方式。

本轮审查包仅交付源码。验收容器是本机验证产物。后续向容器仓库分发前，需要复核当前 OS、浏览器和依赖的扫描结果，以及尚无修复版本的条目。

运行镜像使用 Debian 13 系统包与 Playwright 的 Chromium headless shell。npm、开发依赖和完整 Chromium 浏览器均不进入运行镜像。仓库的定期镜像扫描保留结果供维护者复核。发布前按组件可达性和修复版本判断，源码发布单独评估。
