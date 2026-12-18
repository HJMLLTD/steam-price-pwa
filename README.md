# Steam 比价 PWA（手机网页版）

专为安卓手机设计的 Steam 愿望单与多收藏夹跨区比价工具。零构建、0 元托管在 GitHub + Vercel，支持添加到手机桌面像 App 一样全屏使用，并附带 `ntfy` 定时降价提醒。

> **隐私说明**：代码里**不包含**任何人的 SteamID。每位用户打开网页后在「设置」里填自己的 SteamID，所有收藏夹、设置、排除清单均仅保存在各自手机本地，彼此完全不可见、互不干扰。

---

## 功能特点
- **全站搜索**：支持中/英文搜索 Steam 游戏，一键添加到收藏夹或点开查看多区价格。
- **愿望单 & 多收藏夹**：支持新建、重命名、删除多个收藏夹、卡片一键移出（带撤销）；支持「已排除」专属栏与撤销；支持一键导出/导入 JSON 备份（APK 内支持复制/粘贴 JSON 文本）。
- **AppID 批量导入**：支持每行粘贴 AppID、`AppID 游戏名` 或 Steam 商店链接，自动去重、校验无效 ID、对照原标注防错，内置一键复制 AI 提示词。
- **中文名优先 Steam，其次 Bangumi**：优先显示 Steam 官方简体中文（自动拆分双语标题）；无官方中文时支持点开详情自动查询或设置内一键通过 [Bangumi 番组计划](https://bgm.tv) 公开 API 严格匹配补全并永久缓存。
- **按折扣率判定史低**：区分 `新史低` / `平史低` / `常规史低` / `折扣中` / `无折扣`；已达史低折扣但原价上涨时会标 `原价已涨`。
- **价格时间图 & 常规史低（选填免费 ITAD API Key）**：在设置填入个人 [ITAD API Key](https://isthereanydeal.com/apps/) 后，点开游戏详情底部显示交互式阶梯价格/折扣曲线（支持 `6个月 / 1年 / 2年 / 全部` 与手指滑动查看每日价格）；若历史最大折扣仅出现过 1 次且距今超半年（或之后 ≥2 次更低折扣未复刻），自动将经常性的第二史低归为 `常规史低`。
- **多区史低价（方案 B）**：优先显示接口记录的真实历史最低成交价；遇到接口暂无该区当前币种独立记录的区（如乌/俄/阿/土/港），自动按「当前原价 × 史低折扣」推算并标 `≈`。
- **人民币优先**：所有外区价格优先大字显示折合人民币，小字显示当地货币。
- **区域自定义**：主界面显示区可单选；子界面默认 `中/乌/印/印尼/巴基/乌兹/南非` 7 区（共内置 20 个低价区与港台区），可在设置中自由增删和调序。
- **筛选与排序**：
  - 筛选：`全部` / `无折扣` / `当前折扣` / `常规史低` / `平/新史低` / `新史低` + `隐藏排除`。
  - 排序：`最低价区` 独立分组开关（按最低当前价的区自动分组，顶部吸顶快捷跳转条 + 右下角回到顶部按钮），配合 `当前价` / `当前折扣` 对每个区组内排序。
- **浅色 / 深色主题**：默认清爽浅色，右上角一键切换深色。
- **ntfy 定时降价提醒**：通过 GitHub Actions 每天凌晨 02:00（北京时间）自动检查，发现平/新史低推送到手机。

---

## 本地预览（电脑）
确保电脑已安装 Node.js（18+），双击 `本地预览.bat` 或运行：
```bash
node dev-server.mjs
```
然后浏览器打开 `http://localhost:3000`。

---

## 免费上线到手机（GitHub + Vercel）

### 第 1 步：上传到 GitHub
1. 打开 https://github.com 登录，新建仓库 `steam-price-pwa`（建议选 **Private** 私有）。
2. 上传本文件夹内的文件到仓库（如果是更新已有仓库且你的代码在 `steam-price-pwa/` 子目录下，请点进 `steam-price-pwa/` 文件夹后再上传覆盖）。
3. **重要**：如果要用 `ntfy` 自动提醒，`.github/workflows/price-alert.yml` **必须放在 GitHub 仓库最外层根目录**（`你的仓库/.github/workflows/price-alert.yml`），GitHub 才会识别定时任务。

### 第 2 步：部署到 Vercel
1. 打开 https://vercel.com 用 GitHub 登录 → **Add New Project** → 导入 `steam-price-pwa`。
2. 如果你的代码在 `steam-price-pwa/` 子目录下，在 Vercel 项目 **Settings → Build and Deployment → Root Directory** 设为 `steam-price-pwa`。
3. 其余保持默认，点击 **Deploy**。

### 第 3 步：安装到安卓手机桌面
1. 用安卓 **Chrome** 打开你的 Vercel 网址 → 点右上角 `⋮` → **「安装应用 / 添加到主屏幕」**。
2. 首次打开后，点右上角 **⚙ 设置**，填入你的 17 位 **SteamID**（愿望单需在 Steam 隐私设置中设为公开），再点 **刷新** 即可。

---

## 配置 ntfy 手机降价提醒（可选，免费）

### 1. 手机装 ntfy
在安卓手机安装免费开源的 **ntfy** App（Google Play、F-Droid 或官网 https://ntfy.sh 下载），打开后点右下角 **`+`**，输入一个你自己编的**私密频道名**（例如 `steam-alert-k9m3x7`，建议带随机字母数字防别人猜到），点 **订阅**。
*(注意：如果手机未常开梯子，可在 ntfy App 设置里开启即时通知 / 后台保活。)*

### 2. 在 GitHub 填入 Secrets（密钥，绝不会公开）
打开你的 GitHub 仓库 → **Settings → Secrets and variables → Actions → New repository secret**，逐条添加：

| 名称（Name） | 必填 | 填写内容 |
| :--- | :--- | :--- |
| `NTFY_TOPIC` | **是** | 你刚才在手机 ntfy 订阅的频道名（如 `steam-alert-k9m3x7`） |
| `STEAM_ID` | **是** | 你的 17 位数字 SteamID（愿望单需公开） |
| `APP_URL` | 建议 | 你的网页部署网址（如 `https://your-app.vercel.app`），点通知直接打开网页 |
| `ALERT_LEVEL` | 可选 | `low`（默认，平史低+新史低）/ `new_low`（只推新史低）/ `discount`（所有打折） |
| `EXTRA_APPIDS` | 可选 | 额外监控的游戏 AppID（逗号分隔，可在网页「设置 → 复制收藏夹 ID」一键复制） |
| `REGIONS` | 可选 | 默认 `CN,UA,IN,ID,PK,UZ,ZA` |

### 3. 手动测试一次
1. 打开你的 GitHub 仓库 → 顶部 **Actions** 标签 → 左侧点 **Steam Price Alert (ntfy)**。
2. 点右侧 **Run workflow** → 保持 `send_empty` 为 `true` → 点绿色 **Run workflow**。
3. 等约 30 秒，手机上应该就会收到一条测试弹窗通知！之后它会自动在每天**北京时间凌晨 02:00** 检查一次，有史低才发消息。

---

## 获取独立安卓 APK 安装包（无需 Vercel，纯手机运行）

仓库已内置 Capacitor + GitHub Actions 云端自动打包（`.github/workflows/build-apk.yml`），**无需在电脑安装 Android Studio**，且与 Vercel 网页版**完全共存**。

1. 每次把前端代码 Push 到 GitHub `main` 分支后，会自动触发 **Build Android APK**（也可以在 GitHub 仓库 → 顶部 **Actions** → 左侧 **Build Android APK** → 点 **Run workflow** 手动触发）。
2. 等待约 2～3 分钟变绿，点进这次运行记录，拉到最底部 **Artifacts**，点击 **`steam-price-apk`** 下载压缩包。
3. 解压得到 `app-debug.apk`，发到安卓手机点击安装即可（使用前确保手机网络/梯子能连上 Steam）。
4. **升级提示**：云端 Debug 签名每次不同，升级新版 APK 前请先在旧 App 里点「导出备份」（会复制 JSON 文本到剪贴板），卸载旧版安装新版后点「导入备份」直接粘贴即可。

---

## 数据来源与开源协议
* 实时价格 / 愿望单 / 基础信息：[Steam Web API](https://store.steampowered.com/)
* 历史最低价 / 折扣截止日：[Augmented Steam](https://augmentedsteam.com/)（IsThereAnyDeal）
* 汇率换算：[ExchangeRate-API (Open Access)](https://www.exchangerate-api.com/)
* 中文译名兜底：[Bangumi 番组计划 API](https://bangumi.github.io/api/)
* 本项目采用 [MIT License](./LICENSE) 开源。
