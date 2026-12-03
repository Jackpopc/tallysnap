# TallySnap 公开发布指南（Google Sheets + Microsoft Excel）

工程已为双平台公开发布做好构建拆分：
- **核心对账引擎**：`packages/engine`（零依赖纯 TypeScript，双端共用）
- **通用侧边栏 UI**：`packages/sidebar`（自动识别 Google Sheets `google.script.run`、Excel `Office.js` 与本地预览）
- **Google Sheets 产物**：`packages/gas/dist/`（`Code.js` + `Sidebar.html` + `appsscript.json`）
- **Microsoft Excel + 合规官网产物**：`packages/excel/dist/`（含 `app/index.html`、`manifest.xml`、`index.html`、`privacy.html`、`terms.html`、`support.html`、`icons/`）

---

## 一、先部署静态官网与 Excel 前端（只需 1 次，用于双平台审核）

Google 和微软上架都要求提供**公开 HTTPS 的主页、隐私政策（Privacy Policy）与服务条款（Terms）**，Excel 还需要 HTTPS 托管侧边栏前端。

1. 将 `packages/excel/dist/` 部署到 **Cloudflare Pages** / **Vercel** / **Netlify**（免费 HTTPS）：
   - 例如部署后获得域名：`https://tallysnap.pages.dev`
2. 如果你的域名不是 `https://tallysnap.pages.dev`，用真实域名重新生成 `manifest.xml`：
   ```bash
   TALLYSNAP_ORIGIN=https://你的真实域名 npm --prefix packages/excel run build
   ```
3. 部署前记得把 `packages/site/support.html` 中的示例邮箱替换为你的真实支持邮箱。

---

## 二、Google Sheets 公开发布（Google Workspace Marketplace）

> 需要你本人登录 Google 账号确认的步骤：

1. **创建独立 Apps Script 项目（非单表绑定）**：
   - 打开 [script.google.com](https://script.google.com) → **新建项目**（或本机执行 `npx @google/clasp login` 后创建 standalone 项目）。
   - 将 `packages/gas/dist/` 下的 `Code.js`、`Sidebar.html`、`appsscript.json` 推入或粘贴进去，并点击 **部署 → 新建部署** 生成正式版本。
2. **关联 Google Cloud Project (GCP)**：
   - 在 [console.cloud.google.com](https://console.cloud.google.com) 创建项目，在 Apps Script **项目设置** 中填入 GCP 项目编号。
   - 在 GCP 启用 **Google Workspace Marketplace SDK**。
3. **OAuth 同意屏幕验证**：
   - 填写你的官网 URL、`/privacy.html`、`/terms.html`，提交一段演示视频（YouTube 非公开链接即可）。
   - 因 `appsscript.json` 仅使用 `spreadsheets.currentonly` 与 `script.container.ui`，无外部后端存储，无需高额第三方安全审计。
4. **提交 Marketplace 商店配置**：
   - 上传 `packages/site/icons/icon-128.png`、`icon-32.png`、横幅（220×140）和 3~5 张侧边栏截图，提交审核。

---

## 三、Microsoft Excel 公开发布（Microsoft AppSource）

> 需要你本人登录 Microsoft 账号确认的步骤：

1. **本地/内网先试跑 `manifest.xml`**：
   - 打开 Excel（网页版或桌面版）→ **加载项 → 我的加载项 → 上传我的加载项** → 选择 `packages/excel/dist/manifest.xml`，即可直接在 Excel 侧边栏看到 **TallySnap**。
2. **校验清单格式**（可选）：
   ```bash
   npx office-addin-manifest validate packages/excel/dist/manifest.xml
   ```
3. **注册 Microsoft Partner Center 账号**：
   - 登录 [partner.microsoft.com](https://partner.microsoft.com) 开通 **Microsoft AppSource / Office Store** 开发者身份。
4. **提交 AppSource 审核**：
   - 上传 `packages/excel/dist/manifest.xml`，填写你的 HTTPS 官网、`/privacy.html`、`/support.html` 与截图，提交微软审核。
   - 审核通过后，Windows / Mac / Excel Online 用户均可在 **加载项 → 获取加载项** 中直接搜索安装。
