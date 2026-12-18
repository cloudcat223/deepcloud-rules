# 初始化数据仓库目录说明 (`bootstrap/`)

本目录用于在外部规则仓库中维护可由客户端「初始化数据能力底座」按用户选择拉取并安装的五域数据包：

1. `tvbox/packs.json`：TVBox 单仓 / 多仓订阅链接（`id`, `title`, `url`, `backupUrls[]`, `description`, `recommended`, `tags[]`）
2. `catvod/packs.json`：CatVod 猫源订阅链接（`id`, `title`, `url`, `backupUrls[]`, `description`, `recommended`, `tags[]`）
3. `hiker/commands.json`：海阔视界短口令集合（`id`, `title`, `command`, `targetGroup`, `description`, `recommended`, `tags[]`）
4. `python/index.json` 与 `python/spiders/*.py`：Python 爬虫脚本清单（`id`, `title`, `scriptPath`, `sha256`, `pipDeps[]`, `description`, `recommended`, `tags[]`）
5. `runtime/dependencies.json`：运行环境与依赖包下载地址（`id`, `title`, `kind`, `runtimeId`, `url`, `sha256`, `sizeBytes`, `indexUrl`, `packages[]`, `platforms[]`, `recommended`）

> 所有实际数据均由用户在客户端向导中自主勾选、后台断点初始化，并支持按单项、按板块或一键全量卸载。
