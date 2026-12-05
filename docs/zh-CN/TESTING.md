# 测试

[English](../TESTING.md)

需要启动应用的测试先运行 `npm run build`。使用 `npx playwright install chromium` 安装浏览器。Linux 缺少浏览器系统库时加 `--with-deps`。

| 领域               | 命令                                                                                                                                                  |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| 默认回归           | `npm test`                                                                                                                                            |
| HTTP、本地化和 MCP | `npm run test:e2e`                                                                                                                                    |
| State 保存回执     | `node --test test/experience-save-response.test.js test/experience-store.test.js`                                                                     |
| 任务和调度         | `node --test test/task-lifecycle.test.js test/task-core.test.js test/recurring.test.js`                                                               |
| 窗格与应用导航     | `node --test test/pane-navigation.test.js test/interaction-vnext.test.js test/global-home.test.js`                                                    |
| 交互浏览器场景     | `npm run test:scenarios`                                                                                                                              |
| WebKit 核心回归    | 安装 WebKit 和系统库后运行 `WORKPANE_TEST_WEBKIT=true node --test test/p0.test.js`。                                                                  |
| 发布验证           | 用 `node scripts/release-source.mjs /tmp/workpane.zip` 生成归档。在解压目录运行 `npm ci`，再在有 Docker 的环境运行 `node scripts/smoke-compose.mjs`。 |

默认 runner 收集 `test/*.test.js`。浏览器场景命令执行 TaskRef 和计算输入夹具，覆盖窄屏、键盘恢复、保存并发和宿主动作版本。其他 `test/e2e` 脚本供针对性验证，部分需要自己启动夹具服务或安装浏览器库。参阅 [WebKit 配置](../../test/e2e/experience-webkit-deps.md)。

CI 也用 WebKit 验证重算时的滚动和焦点。装好 WebKit 后可运行 `EXPERIENCE_BROWSER=webkit node test/e2e/experience-calculation-input-ui.mjs`。功能场景用一种语言运行，`test/i18n.test.js` 单独检查语言包对应关系和语言切换。

夹具使用独立存储，数据可用合成示例或获准公开的案例。Experience 问题请附独立 Artifact JSON 和逐步操作。[Transformer 回放](../../test/fixtures/experience-transformer/README.zh-CN.md)提供问题版和修订版。遇到回归时保留失败操作、实际错误和复现步骤。截图证据记录浏览器、视口和主题。
