# PaperEye Office

PaperEye Office 是 PaperEye 的 Excel 只读预览基础服务，基于 ONLYOFFICE Docs Community / `ONLYOFFICE/web-apps` 维护一个最小 fork。

- 服务名：**PaperEye Office**
- 仓库：https://github.com/wangdadatao/papereye-office
- 上游：https://github.com/ONLYOFFICE/web-apps
- 上游基线：`9c0ca538c3b211052347df09d2a4d6781f023403`（ONLYOFFICE Docs 9.4.0）
- 镜像版本：`papereye-office:9.4.0-nav.1`
- 许可证：GNU AGPL v3；保留 ONLYOFFICE Logo、版权、法律声明和商标归属

## 修改内容

修改日期：2026-07-14。

本 fork 只增加 PaperEye 所需的无刷新表格定位能力：

```js
editor.navigateToSpreadsheetRange("'Second Sheet'!B3:D4");
```

调用后在现有 iframe 和文档会话内完成：

1. 切换到目标 Sheet；
2. 滚动到目标单元格或范围；
3. 使用 ONLYOFFICE 原生选区高亮；
4. 不重新下载、解析或加载文档。

调用链：

```text
PaperEye portal
  -> DocsAPI.DocEditor.navigateToSpreadsheetRange(reference)
  -> internalCommand: papereye:navigateToRange
  -> Spreadsheet Main.onInternalCommand
  -> Asc.editor.asc_findCell(reference)
  -> switch sheet + scroll + native selection
```

输入约束：

- `reference` 必须是字符串，最大 255 字符，不允许控制字符；
- PaperEye 统一发送带 Sheet 的 A1 引用，例如 `'发票明细'!F18`、`'Packing List'!B3:D4`；
- Sheet 名中的单引号使用 Excel 规则转义为两个单引号；
- 只能在 `onDocumentReady` 之后调用；
- 该 API 只用于 Spreadsheet，其他编辑器调用会抛出错误。

## 源码与镜像组织

本仓库是源码 fork，同时提供轻量镜像构建层：

```text
papereye/
├── Dockerfile
├── docker-compose.yml
├── .env.example
├── docker/apply_navigation_patch.py
└── tests/
```

完整 DocumentServer 从官方 `onlyoffice/documentserver:9.4.0` 镜像继承。构建脚本把本 fork 的同等源码改动应用到镜像内的：

- `apps/api/documents/api.js.tpl`
- `apps/spreadsheeteditor/main/app/controller/Main.js`

容器首次启动仍由 ONLYOFFICE 官方启动脚本完成模板展开、版本 Hash 注入和 gzip 静态资源生成，避免复制未经编译的源码模板覆盖正式构建产物。

## 构建与启动

```bash
cd papereye
cp .env.example .env
# 修改 .env 中的 JWT_SECRET，至少 32 个随机字符
docker compose build
docker compose up -d
curl http://localhost:18090/healthcheck
```

生产环境保持：

```dotenv
ALLOW_PRIVATE_IP_ADDRESS=false
```

只有本地自动化测试通过 `host.docker.internal` 提供 fixture 时才设为 `true`。

## 测试

静态检查：

```bash
node papereye/tests/verify-source.mjs
python3 -m py_compile papereye/docker/apply_navigation_patch.py
```

端到端测试见 `papereye/tests/run-e2e.sh`。测试会启动独立的 `papereye-office-e2e` 容器和无头 Chromium/Edge，连续定位不同 Sheet 的单元格与范围，并断言：

- `onDocumentReady` 只触发一次；
- iframe target 未替换；
- 三次选区与目标一致；
- 无 ONLYOFFICE 错误事件。

## 与 PaperEye 的职责边界

PaperEye 主服务负责：

- `fileId + tenantId` 权限校验；
- 私有 OSS 短期签名 URL；
- ONLYOFFICE 初始化 JWT；
- `evidence_refs -> sheet-range anchor`；
- 把 `sheetName + a1Range` 转为 Excel 引用并调用导航 API。

PaperEye Office 负责：

- Excel 高兼容只读渲染；
- 图片、图表、透视表等尽量还原；
- 在现有会话中切 Sheet、滚动和原生选区高亮。

不提供在线编辑、协同编辑、保存回调和 PaperEye 业务权限判断。

## 同步上游

不要直接追踪 `master` 浮动版本。每次升级按明确的 ONLYOFFICE 发布版本执行：

```bash
git fetch upstream
git checkout papereye/9.4.0-nav
git rebase <新的上游固定提交>
node papereye/tests/verify-source.mjs
docker compose -f papereye/docker-compose.yml build
bash papereye/tests/run-e2e.sh
```

升级完成后更新：

- `papereye/Dockerfile` 的基础镜像版本；
- 本文的上游基线；
- 镜像版本；
- `NOTICE-PAPEREYE.md` 修改记录；
- PaperEye 主仓库的基础服务文档。

## AGPL 与源码提供

这是对 AGPL 软件的网络服务修改版。部署给用户使用时：

1. 保留 ONLYOFFICE Logo、版权和法律声明；
2. 明确标注这是基于 ONLYOFFICE 修改的 PaperEye Office；
3. 向用户提供当前运行版本的对应源码：
   `https://github.com/wangdadatao/papereye-office`；
4. 保留精确 commit、Dockerfile、构建脚本和修改记录，确保用户能够获得对应源代码；
5. 不宣称获得 ONLYOFFICE 商标授权或官方背书。

PaperEye 业务系统与该服务保持独立进程，通过 HTTP / JavaScript Integration API 集成。商业上线前仍应由法务确认最终部署和源码提供页面。
