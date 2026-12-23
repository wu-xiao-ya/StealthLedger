# 影记离线版 StealthLedger Offline

[下载签名 APK](https://github.com/wu-xiao-ya/StealthLedger/releases/latest) | [上游项目](https://github.com/y3078266584/StealthLedger)

独立包名 `com.autobilling.app.offline`，与原版账本分开。安装前请自行导出原版账单，避免卸载丢失。
## 2.0 离线版

保留 1.x 离线版的签名、包名和 IndexedDB 数据库，首次打开新增账户、计划、模板和事件表。升级前请先导出旧账，不要卸载。迁移后的数据库不能直接降级；请保留 2.0 JSON 备份，发生问题时用更高版本号的兼容修复包恢复。Excel 只含流水，不可用于完整恢复。

- 概览以每日小票组织流水，支持月预算、快捷模板和待核对队列。日历查看或补记明细，报告可下钻到分类。
- 钱包分别记录资产、负债及还款。未分配账户的旧账不改变余额。退款关联原交易，冲减退款日支出。月度计划在应用打开时处理，不提供后台定时扣款。
- 自动采集仅限微信和支付宝。无障碍会读取页面可访问文本判断支付结果，通知可选，可能漏记或误识别。可在系统中撤销权限。移除剪贴板监听，禁止 INTERNET。应用私有账本及导出文件未另行加密。
- 设置可导入 CSV、导出工作簿及完整 JSON 备份。恢复会替换当前账本，先导出当前数据。导入后请核对冲突和退款。

## 构建与发布

Node 24、JDK 21。运行 npm ci、node --test tests/ledger.test.js、npm run cap-sync。GitHub Actions 的 Offline APK 工作流仅在 main 上签名和发布。发布前递增 android/app/build.gradle 和 package.json 版本；签名与最终清单由工作流校验。
