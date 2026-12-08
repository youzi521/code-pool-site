# 兑换码共享池（部署包）

社区用户自愿分享 Muse 兑换码的单页网站：码公开展示、点击复制计数、提交分享、查询状态，每个码展示 24 小时后自动下架，列表每小时随机重排。

## 技术构成

- `server.js`：零依赖 Node 服务（只用 Node 自带模块和全局 `fetch`，Node 18+ 即可），同时提供页面和 API（本地/VPS/Render 用这个）。
- `api/` + `vercel.json`：Vercel Serverless 形态，函数与 `server.js` 规则一致，数据只走 Upstash（Vercel 部署用这套）。
- `netlify/functions/` + `netlify.toml`：Netlify Functions 形态，逻辑复用 `api/_lib.js`，`netlify.toml` 把 `/api/...` 原路径 rewrite 到对应函数，前端零改动，数据同样只走 Upstash（Netlify 部署用这套）。
- `public/index.html`：全部前端（原生 HTML/CSS/JS，无构建步骤），两种形态共用。
- 存储两种模式，自动切换：
  - **文件模式（默认）**：数据存 `data/codes.json`，运行时自动创建。记录只有三个字段：码、提交时间、复制次数。
  - **Upstash 模式**：设置了 `UPSTASH_REDIS_REST_URL` 和 `UPSTASH_REDIS_REST_TOKEN` 两个环境变量时，数据存 Upstash Redis（一个 key 存整个池的 JSON），走其 HTTPS REST 接口，不需要装任何包。云平台文件系统不持久时用这个模式，重启不丢数据。

不需要装任何 npm 包。

## 本地运行

```bash
node server.js
# 打开 http://localhost:3000
```

改端口：`PORT=8080 node server.js`（不设任何 Upstash 环境变量就是文件模式，和之前行为一致）

## 免费部署（当前主推）：Netlify + Upstash

Netlify 免费计划不用绑卡，用 GitHub 账号即可注册，没有手机短信验证。本包已带 Netlify 形态：`netlify/functions/` 下是四个 API 端点的函数（逻辑复用 `api/_lib.js`，与 `server.js` 规则一致），`netlify.toml` 已声明静态目录与函数目录、并把 `/api/...` 原路径 rewrite 到对应函数，所以 `public/index.html` 零改动。数据只存 Upstash（Netlify 函数无状态、文件系统不持久，Upstash 是必需的）。

### 第 1 步：建 Upstash 免费 Redis 数据库

同下面 Render 章节的第 1 步，先拿到 `UPSTASH_REDIS_REST_URL` 和 `UPSTASH_REDIS_REST_TOKEN` 两个值存好（Token 不要发给任何人、不要提交到 GitHub）。

### 第 2 步：把代码放到 GitHub

把本文件夹推到一个 GitHub 仓库（包含 `netlify/`、`netlify.toml`、`api/`、`public/`、`package.json` 等）。注意 `api/` 也要带上：Netlify 函数复用了 `api/_lib.js` 的存储与规则逻辑。

### 第 3 步：在 Netlify 导入仓库并部署

1. 打开 https://app.netlify.com ，点 **Sign up / Log in**，选 **GitHub** 用 GitHub 账号登录。
2. 点 **Add new project → Import an existing project**，连接 GitHub 后选择上一步的仓库。
3. 构建设置不用改：`netlify.toml` 已写明 publish 目录是 `public`、函数目录是 `netlify/functions`、无构建步骤，Netlify 会自动读取。
4. 在部署向导的 **Environment variables** 里加两个变量（也可以部署后在 **Site settings → Environment variables** 里补，补完要重新 Deploy 一次）：
   - `UPSTASH_REDIS_REST_URL`
   - `UPSTASH_REDIS_REST_TOKEN`
   - `ADMIN_KEY`（可选但推荐：站长浏览量统计的查看口令，见下面「浏览量统计」一节；不设则统计页用不了）
5. 点 **Deploy**，等部署完成，Netlify 会给一个 `https://随机名字.netlify.app` 地址（可在 Site settings → General 里改成你想要的名字），那就是网站地址。
6. 上线后先自己提交一个测试码、再刷新列表确认能看到，即完成存储联调验证。若页面打开但接口报错，多半是环境变量没填或填错：接口会返回 500 并写明缺哪个变量，改好后重新 Deploy 一次。

说明：Netlify 免费层函数按量计费额度对这个小站足够；数据全在 Upstash，函数无状态、重启不丢数据，也没有常驻实例休眠问题。

## 免费部署（备选）：Vercel + Upstash

Vercel Hobby 免费计划不用绑卡。注意：Vercel 新账号注册目前可能要求手机短信验证，国内 +86 号码可能收不到验证码；注册过不去就用上面的 Netlify 方案。本包已带 Vercel 形态：`api/` 下是 Serverless 函数（与 `server.js` 规则一致），`public/index.html` 是静态前端，数据只存 Upstash（Vercel 无常驻进程、文件系统不持久，所以 Vercel 形态下 Upstash 是必需的，不是可选）。

### 第 1 步：建 Upstash 免费 Redis 数据库

同下面 Render 章节的第 1 步，先拿到 `UPSTASH_REDIS_REST_URL` 和 `UPSTASH_REDIS_REST_TOKEN` 两个值存好（Token 不要发给任何人、不要提交到 GitHub）。

### 第 2 步：把代码放到 GitHub

把本文件夹推到一个 GitHub 仓库（包含 `api/`、`public/`、`vercel.json`、`package.json` 等）。

### 第 3 步：在 Vercel 导入仓库并部署

1. 打开 https://vercel.com 注册/登录，点 **Add New → Project**，选择上一步的 GitHub 仓库点 **Import**。
2. Framework Preset 保持 **Other** 即可，不用改构建设置（`vercel.json` 已声明函数运行时）。
3. 在 **Environment Variables** 里加两个变量（值就是第 1 步的两个）：
   - `UPSTASH_REDIS_REST_URL`
   - `UPSTASH_REDIS_REST_TOKEN`
4. 点 **Deploy**，等构建完成，Vercel 会给一个 `https://你的项目名.vercel.app` 地址，那就是网站地址。
5. 上线后先自己提交一个测试码、再刷新列表确认能看到，即完成存储联调验证。若页面打开但接口报错，多半是环境变量没填或填错：接口会返回 500 并写明缺哪个变量，改好后在 Vercel 里重新 Deploy 一次。

说明：Vercel 免费函数闲置不休眠，但每次请求是冷/热启动无状态函数，响应速度足够这个小站用；数据全在 Upstash，函数重启不丢数据。

## 免费部署（备选）：Render + Upstash

Render 免费 Web Service 的文件系统是临时的，服务重启/休眠唤醒后本地文件会清空，所以配合 Upstash 免费 Redis 存数据。两个都是免费层，够这个小站用。

### 第 1 步：建 Upstash 免费 Redis 数据库

1. 打开 https://upstash.com 注册/登录，进 Console。
2. 点 **Create Database**，名字随便（如 `code-pool`），类型选 Regional，区域选离访客近的，一路默认创建（免费计划）。
3. 进数据库详情页，在 **REST API** 区域复制两样东西，先存好：
   - `UPSTASH_REDIS_REST_URL`（形如 `https://xxxx.upstash.io`）
   - `UPSTASH_REDIS_REST_TOKEN`（一长串字符）
   - ⚠️ Token 等于数据库密码，不要发给任何人、不要写进代码或提交到 GitHub。

### 第 2 步：把代码放到 GitHub

把本文件夹（含 `server.js`、`public/`、`package.json`、`render.yaml`）推到一个 GitHub 仓库。注意别把任何带 Token 的文件传上去——Token 只在下一步填进 Render 后台。

### 第 3 步：在 Render 新建 Web Service

1. 打开 https://render.com 注册/登录，进 Dashboard。
2. **New → Web Service**，连接上一步的 GitHub 仓库。
   - 仓库里带了 `render.yaml`，Render 会自动识别（也可以走 Blueprint 一键创建），关键配置为：Runtime = Node、Build Command = `npm install`（无依赖，秒过）、Start Command = `node server.js`、Plan = Free。
   - 端口不用管：Render 会注入 `PORT` 环境变量，代码已经读它。
3. 在 **Environment** 里加两个环境变量（值就是第 1 步复制的两样）：
   - `UPSTASH_REDIS_REST_URL`
   - `UPSTASH_REDIS_REST_TOKEN`
4. 点 **Create Web Service / Deploy**，等构建完成，Render 会给一个 `https://你的服务名.onrender.com` 地址，那就是网站地址。

说明：Render 免费实例闲置约 15 分钟会休眠，下一个访客打开时要等几十秒唤醒，这是免费层的通病，不影响数据（数据在 Upstash 里）。Upstash 模式目前未用真实凭证实测过；上线后先自己提交一个码、隔几分钟再打开看还在不在，即可确认存储通了。

### 其他部署方式

- **云服务器 / VPS（数据能长期保留）**：上传整个文件夹后 `pm2 start server.js --name code-pool`，前面再套 Nginx + 域名 + HTTPS 即可。不设 Upstash 环境变量就是文件模式。
- **Netlify**：已专门适配，见上面「免费部署（当前主推）：Netlify + Upstash」一节。
- **Vercel**：已专门适配，见上面「免费部署（备选）：Vercel + Upstash」一节（用的是 `api/` 函数形态，不是常驻 `server.js`）。

## 接口一览

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/codes?page=1` | 码池列表：仅未过期，按小时洗牌，每页 60 个 |
| POST | `/api/codes` `{ "code": "ABC123" }` | 提交分享：6 位字母数字校验、自动转大写、在池中去重 |
| POST | `/api/codes/:code/copy` | 复制计数 +1 |
| GET | `/api/codes/:code` | 查询单个码的状态、复制次数、下架时间 |
| POST | `/api/view` | 记一次首页浏览（首页加载时静默调用，只回 `{ ok: true }`，不返回任何数字） |
| GET | `/api/stats?key=口令` | 站长浏览量统计（口令保护，见下节） |

## 浏览量统计（只有站长能看）

- 首页每次打开会静默调用一次 `POST /api/view`：总浏览量 +1、当天浏览 +1，页面上不显示任何数字，访客无感。
- 数据存 Upstash 的 `code-pool:views` 这个 key（`server.js` 文件模式下存 `data/views.json`），结构为 `{ total, days: { "YYYY-MM-DD": 次数 } }`，日期按 Asia/Shanghai 计算，只保留最近 30 天。
- 查看页：部署后打开 `https://你的站点/stats.html`，输入站长口令即可看总浏览量、今日浏览、最近 7 天明细和当前池中码数。口令会存在本机浏览器 localStorage 里，下次免输。首页没有任何指向这个页面的链接，只有知道地址的人能找到。
- **必须先设置口令，否则统计接口不可用**：口令通过环境变量 `ADMIN_KEY` 配置（值由站长本人定，不要写进代码或提交到 GitHub）：
  - **Netlify**：Site settings → Environment variables → Add a variable，变量名 `ADMIN_KEY`，值填站长口令，保存后重新 Deploy 一次生效。
  - **Vercel**：项目 Settings → Environment Variables 里同样加 `ADMIN_KEY`，重新 Deploy 生效。
  - **server.js（本地/Render）**：启动时带上 `ADMIN_KEY=口令 node server.js`；Render 在 Environment 里加同名变量。
- 没设置 `ADMIN_KEY` 时，`GET /api/stats` 返回 500 并提示「站长口令未配置」；口令传错返回 403。

## 规则说明

- 每个码自提交起公开展示 24 小时，到期自动从列表消失，查询显示「已过期下架」。
- 已过期的码可以被重新提交，重新计时 24 小时。
- 列表顺序按当前小时做种子洗牌：同一小时内顺序稳定（翻页不乱），整点自动重排。
- 本站为独立社区项目，与 Muse 官方无关；兑换码有效性以官方页面为准（页脚已带此声明）。
