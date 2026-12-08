# ACTIVE / RUNNING Playwright 回归报告（2026-12-08）

> 驱动：`/tmp/opencode/qa/qa.mjs`（22 项功能断言，headless Chromium），
> 目标：Summary-First 新构建本地服务（与线上一致的 dist 产物）。

## 结果：22/22 PASS，0 console/page error，0 资源 404

| 组 | 断言 |
|---|---|
| 首屏卡 | goals-card、heatmap(+all-years)、journey、pb-window-card、today-marker |
| 省级 | provinces、province-orientation（黑龙江 0.19 < 海南 0.95）、province-rows 15、province-filter、province-clear |
| 轨迹墙 | wall、wall-cards 130、wall-year-tab、wall-2019-fully-drawn（193/193） |
| 导出 | png-export 110KB |
| 导航 | all-years-jump、calendar、heatmap-dayclick、light-theme |
| 深链 | **deeplink-date**（`?date=2026-09-25` 直达当年：分片加载→选中→详情，`to-detail=1076ms`） |
| 移动端 | mobile-no-overflow（390px 无横向溢出） |

## Summary-First 专项（本轮新增验证）

| 场景 | 结果 |
|---|---|
| 深链 `?date=`（当年 + 历史年分片冷加载） | ✅ 到详情 1076ms，日历/地图恢复选中 |
| 深链 `?year=`（分片未加载年） | ✅ 该年骨架→数据落位→全卡正确 |
| 深链 `?run_id=`（需跨分片定位） | ✅ 升级加载全部年份后恢复选择+3D |
| 刷新恢复选择 | ✅（URL 即状态，hydrate 前不覆盖 query） |
| 未知年份（`?year=2011` / 点 2015 不再 fetch 2014） | ✅ 不发请求，空态渲染（404 归零） |
| 分片 404 处理 | ✅ 终态提示 + 「重试」按钮，不自动重试风暴（单测锁定） |
| 加载骨架 | ✅ 首屏卡与揭示区均有骨架，高度=实测卡高 |
| 慢速网（1.6Mbps CDP） | ✅ 首屏 6.1-6.7s 完整数字渲染，后台仅 1 分片起步 |

Playwright 冒烟（CI 内 `scripts/smoke-theme.mjs`）+ 新增 `pnpm run test`（21 例）已进 `ci.yml` 门禁。
