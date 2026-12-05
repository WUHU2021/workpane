# Experience 依赖记录

[English](../EXPERIENCE-DEPENDENCIES.md)

Workpane 使用独立的 OpenUI 语言和 React 库，并提供权限、状态存储、技术校验、受控动作和截图。

| 依赖                              | 固定版本 | 许可证 |
| --------------------------------- | -------- | ------ |
| @openuidev/lang-core              | 1.2.1    | MIT    |
| @openuidev/react-lang             | 1.2.1    | MIT    |
| @openuidev/intelligent-ui-library | 0.0.4    | MIT    |
| @openuidev/react-components       | 0.0.6    | MIT    |

构建脚本 `scripts/patch-openui.mjs` 检查版本与代码片段，并对 null 与 SVG 子元素数组做兼容修正。Workpane 读取 OpenUI 的组件标识，使已命名语句可用于截图定位和批注。依赖锁文件记录完整性校验，KaTeX 固定为 0.18.2。

原始许可证和版权声明见 [第三方许可证](#第三方许可证)。

## 第三方许可证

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
