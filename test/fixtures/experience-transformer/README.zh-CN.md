# Transformer 可视化回归

[English](README.md)

[before.json](before.json) 是原始独立 Experience Artifact，[after.json](after.json) 是同一页面的紧凑修订。两者包含程序、默认视图状态和计算，不依赖工作空间、外部资源或用户持久状态。

1. 在仓库根目录运行 `npm ci` 和 `npx vite --host 127.0.0.1`。
2. 在 Vite 地址打开 `/test/e2e/experience-calculation-input.html?layout=before`。将视口设为 390 CSS px，滚动到 Model configuration。滑杆和选择控件竖排，相关内容之间留白较大。
3. 将同一链接的参数改为 `?layout=after`。两个滑杆并排，两个选择控件同占下一行。Multi-Head Attention 图形和指标上下相邻。
4. 将 Encoder layers 从 6 调到 7。图中的编码器层数更新，图形保持可见，页面滚动位置和输入焦点也保持稳定。短暂闪动可用修复前的原始渲染器复现。本回放对两份 Artifact 都使用当前检出提交的渲染器。

自动回放见[测试指南](../../../docs/zh-CN/TESTING.md)中的计算输入浏览器场景。捕获回归也会在相同视口检查原始及紧凑 Artifact。
