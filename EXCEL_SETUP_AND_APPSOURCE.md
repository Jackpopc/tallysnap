# TallySnap — Excel 本地安装 (Sideloading) 与 AppSource 上架指南

## 一、本地预览模式（无需 Excel，立即可用）

在普通浏览器中运行即可使用内置的脏数据夹具（银行流水、ERP 台账、合并单元格报销表、供应商发票表）测试全部三大模块：

```bash
npm run dev
# 打开 http://localhost:3000
```

---

## 二、本地 HTTPS 启动（Excel 插件强制要求 HTTPS）

Microsoft Excel（macOS / Windows / Web）加载任务窗格插件时要求 `manifest.xml` 中的 `SourceLocation` 为 **HTTPS**。

1. 生成并信任本地开发证书（首次运行）：
   ```bash
   npx office-addin-dev-certs install
   ```
2. 将证书路径配置到 `vite.config.ts` 的 `server.https`（或使用 `local-ssl-proxy --source 3000 --target 3001` 转发）：
   ```bash
   npx local-ssl-proxy --source 3000 --target 3001
   # 另一个终端运行：
   npm run dev -- --port 3001
   ```

---

## 三、macOS Excel 本地加载（Sideloading）

1. 关闭并重新打开一次 Microsoft Excel，确保其插件目录已初始化。
2. 将项目根目录的 `manifest.xml` 复制到 Excel for Mac 的 wef 目录：
   ```bash
   mkdir -p ~/Library/Containers/com.microsoft.Excel/Data/Documents/wef
   cp manifest.xml ~/Library/Containers/com.microsoft.Excel/Data/Documents/wef/tallysnap-manifest.xml
   ```
3. 打开 **Excel for Mac** -> 新建或打开工作簿 -> 顶部菜单 **插入 (Insert)** -> **加载项 (Add-ins)** -> **我的加载项 (My Add-ins)** -> 选择 **TallySnap**。
4. 点击开始选项卡右侧的 **Open TallySnap** 按钮即可打开 340px 侧边栏。

---

## 四、Windows Excel 本地加载（Sideloading）

1. 在本地创建一个共享文件夹（例如 `C:\TallySnapManifest\`），将 `manifest.xml` 放入其中，右键文件夹 **属性 -> 共享**，获取网络共享路径（如 `\\localhost\TallySnapManifest`）。
2. 打开 **Excel for Windows** -> **文件 (File)** -> **选项 (Options)** -> **信任中心 (Trust Center)** -> **信任中心设置** -> **受信任的加载项目录 (Trusted Add-in Catalogs)**。
3. 在 **目录 URL** 中填入上述共享路径，点击 **添加目录**，勾选 **在菜单中显示 (Show in Menu)**，点击确定并重启 Excel。
4. 重启后点击 **插入 -> 我的加载项 -> 共享文件夹 (Shared Folder)** -> 选择 **TallySnap**。

---

## 五、Excel 网页版 (Excel on the Web) 加载

1. 登录 [Excel Online](https://excel.office.com/) 并打开任意工作簿。
2. 点击 **插入 (Insert)** -> **加载项 (Add-ins)** -> **上传我的加载项 (Upload My Add-in)**。
3. 选择本项目的 `manifest.xml` 上传即可立即在网页版右侧栏运行。

---

## 六、Microsoft AppSource 上架准备清单

1. **生产环境静态托管**：
   - 执行 `npm run build` 生成 `dist/` 静态产物，部署到支持 HTTPS + TLS 1.2+ 的 CDN/托管服务（如 Azure Static Web Apps / Cloudflare Pages / Vercel）。
2. **更新 `manifest.xml`**：
   - 将所有 `https://localhost:3000` 替换为你的生产 HTTPS 域名；
   - 确保 `<Id>` 为正式发布唯一的 GUID；
   - 确认 `<SupportUrl>`、`<AppDomains>` 可公网访问；
   - 准备 `16x16`、`32x32`、`80x80` PNG 图标（已预留路径 `/assets/icon-*.png`）。
3. **Manifest 合规校验**：
   ```bash
   npx office-addin-manifest validate manifest.xml
   ```
4. **隐私政策与安全合规**：
   - 明确声明 **TallySnap 核心引擎 100% 在用户本地浏览器/Excel 沙箱中运行**，不上传表格数据至任何第三方服务器；
   - 若用户启用可选 BYOK AI 别名推荐，仅向用户自填的 Gemini / OpenAI 端点发送脱敏后的未匹配实体名称列表，API Key 仅存本地 `localStorage`。
5. **跨平台验收矩阵**：
   - 在 Windows Excel (Microsoft 365)、macOS Excel、Excel on the Web 三端完成加载、对账写入新 Sheet、清洗写入新 Sheet、公式写入与高亮验证；
   - 录制 1–2 分钟功能演示视频并准备 5 张 1366×768 截图提交 Microsoft Partner Center。
