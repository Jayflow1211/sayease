# SayEase 开发、测试、发布

产品名是 SayEase。仓库目录为 `sayease`。当前可发布版本是 Chrome 扩展 1.1.2 加 Cloudflare Worker `sayease-api`。手机端和桌面全局快捷键不在这条流程里。Chrome 商店的第一条条目要在后台手工建立，之后的版本由发布脚本上传。

开发和正式版用同一套源码。打包时只替换三个配置：服务端地址、联系邮箱、隐私政策链接。录音、转发、转写和写回输入框的代码没有另一份。

| | 开发 | 正式 |
|---|---|---|
| 配置 | `chrome/config.dev.json` | `chrome/config.release.json` |
| 扩展请求的地址 | `http://127.0.0.1:8787` | `https://sayease-api.sayease-jxs.workers.dev` |
| 怎么得到 `dist` | `npm run build` | `npm run package` 中途会生成，结束后把 `dist` 改回开发版 |
| 给人安装的文件 | 不安装 `dist` | `chrome/release/sayease-<版本>.zip` 解压后的文件夹 |

`config.release.json` 里的 `release` 是配置文件名，不是服务器名。正式地址来自 `npm run deploy` 打印的 `https://…workers.dev`。

## 开发

两个终端都从仓库根目录 `sayease` 开始。

```powershell
cd server
npm run local
```

```powershell
cd chrome
npm run build
```

Chrome 打开 `chrome://extensions`，打开开发者模式，加载 `chrome/dist`。安装后点一次 Allow microphone。`dist` 里的接口是本机 `8787`，本机服务没开时，录音可以开始，停止后不会写出文字。

Groq key 只放在 `chrome/.env.local`：

```text
GROQ_API_KEY=...
```

这个文件被 gitignore，不进仓库，也不进安装包。本地服务端从这里读取 key。

## 测试

在 `chrome` 目录：

| 命令 | 作用 | 何时跑 |
|---|---|---|
| `npm test` | 16 个扩展单元测试：额度错误、写入光标、密码框不显示控件 | 每次改扩展 |
| `cd ../server; npm test` | 服务端单元测试：额度、IP 上限、Groq 失败不计费、webhook | 每次改服务端 |
| `npm run e2e:widget` | 控件状态，假后台，不调用 Groq | 改了圆点、悬停、写入 |
| `npm run e2e:extension` | 38 项。真扩展、本地服务端、合成语音、真的调用 Groq。通过只说明录音、转发、写回和侧边栏这条链路是通的。合成语音的转写可以是近似句子，不代替和 Win+H 或 Mac 听写的准确度对比 | 发布前，或改了录音、转发、侧边栏 |

`e2e:extension` 占用本机 `8766` 和 `8787`。如果 `8766` 上已经有别的网站，测试会打到错误页面。需要本机已安装 Chrome，并设置：

```powershell
$env:PUPPETEER_EXECUTABLE_PATH = "C:\Program Files\Google\Chrome\Application\chrome.exe"
```

PowerShell 的 `curl` 是 `Invoke-WebRequest`。服务端正常时 `GET /v1/status` 返回 HTTP 400 和 `{"error":"bad_install_id"}`，PowerShell 会把它印成红色错误。这表示服务在线。用浏览器打开同一地址即可确认。

## 发布

第一次部署才需要这些手工步骤。以后用下面的脚本。

1. 在 `server` 目录执行 `npx wrangler login`，在浏览器里点 Allow。网站登录和这条命令不是同一次授权。
2. `npx wrangler d1 create sayease`。把 `database_id` 写入 `server/wrangler.toml`，`binding` 保持 `DB`。
3. `npm run db:remote`。
4. 账号还没有 `workers.dev` 子域名时，先在 Cloudflare 注册一个。当前子域名是 `sayease-jxs`。
5. 写入密钥，不要把值写进文件：

```powershell
npx wrangler secret put GROQ_API_KEY
npx wrangler secret put IP_SALT
npx wrangler secret put LEMON_WEBHOOK_SECRET
```

6. 隐私政策用 `chrome/store/privacy-policy.md` 建一个 **public** GitHub Gist。当前链接是 https://gist.github.com/Jayflow1211/92a0f569f464f60836f8415a4b46e81b 。

## 发布脚本

在仓库根目录运行。三个开关可以一起用，顺序无所谓。脚本只识别这三个词，其它参数会被忽略。

```powershell
$env:PUPPETEER_EXECUTABLE_PATH = "C:\Program Files\Google\Chrome\Application\chrome.exe"
node scripts/release.mjs --full --deploy --store
```

在 `chrome` 目录等价于 `npm run ship`。`ship` 本身不带开关，开关要写在 `--` 后面：

```powershell
npm run ship -- --full
```

| 改了什么 | 命令 |
|---|---|
| 只确认能打包 | `node scripts/release.mjs` |
| 扩展、图标或文案 | `node scripts/release.mjs --full` |
| 服务端或 `wrangler.toml` | `node scripts/release.mjs --full --deploy` |
| 商店条目和 `chrome/.store.local` 都已就绪，且只改了扩展 | `node scripts/release.mjs --full --store` |
| 商店已就绪，服务端也改了 | `node scripts/release.mjs --full --deploy --store` |

只改图标、文案或扩展逻辑时不要加 `--deploy`。

| 开关 | 额外做的事 | 还需要 |
|---|---|---|
| 无 | 检查正式配置、线上 API、隐私政策，跑服务端测试，打 zip | 正式 API 和隐私政策链接已经在线 |
| `--full` | 打包前跑 `e2e:extension` | `PUPPETEER_EXECUTABLE_PATH`，`chrome/.env.local` 里的 `GROQ_API_KEY`，本机 `8766` 和 `8787` 空闲 |
| `--deploy` | 服务端测试后执行 `npm run deploy`，再查一次 `/v1/status` | 已经 `npx wrangler login`，`database_id` 不是占位符 |
| `--store` | zip 校验通过后上传已有商店条目 | `chrome/.store.local`，或下面五个 `CHROME_*` 环境变量。环境变量优先于文件 |

脚本固定按这个顺序执行，没打开的开关就跳过：

1. 拒绝 `config.release.json` 里的占位符、`example.com` 和本机地址。`api` 必须是 `https://`。
2. 请求正式服务端 `/v1/status`，必须看到 `bad_install_id`。
3. 打开隐私政策链接，页面要成功打开，并且同时含有 “SayEase Privacy Policy” 和配置里的邮箱。
4. 跑服务端测试。
5. `--deploy`：部署 Worker，然后重新检查 `/v1/status`。
6. `--full`：跑 `e2e:extension`。
7. 跑扩展单元测试并打包。zip 内的 `config.js` 和 `manifest.json` 必须指向同一个正式地址，且不能再出现占位符。
8. 把 `chrome/dist` 恢复成开发版，并打印 `Release package is ready`。
9. `--store`：先跑 `scripts/chrome-webstore.test.mjs`，再读取凭证、上传 zip、轮询上传状态。`wrangler.toml` 里不再有三档 `CHECKOUT_` 静态链接，结账地址由 Paddle 按次生成，这一项保持草稿、不提交审核。

成功时退出码是 0。失败时打印 `Release stopped:`，退出码是 1。打包之前失败，不会改掉上一次的 zip。`--store` 缺凭证时，zip 已经写好，退出码仍是 1，这一行只表示没有上传。收款链接还是占位符时，上传草稿后退出码是 0，并打印 `Draft uploaded`。提交审核成功时打印 `Submitted for review`。

装正式包时，解压 `chrome/release/sayease-<版本>.zip`，在 `chrome://extensions` 里移除旧的 SayEase，加载解压目录。不要加载 `chrome/dist`。安装后点一次 Allow microphone，再在网页输入框里说一句。

在 `chrome/` 目录本地加载测试（解压到 `D:\workspace\indie\expo-go\sayease-<version>`，与 `full-test.md` 步骤 2 一致）：

```powershell
npm run load-test          # 跑测试、打 release 包、解压覆盖
npm run load-test:unpack   # 只解压当前 manifest 版本对应的 zip（须先 package）
```

## Chrome 商店

Chrome Web Store API 不能创建第一条商品，也不能替你填写商店文案、隐私声明和可见性。这些只做一次。之后每次发版把 `static/manifest.json` 的 `version` 加一，再由脚本上传 zip 并提交审核。

第一次：

1. 用要长期持有这个扩展的 Google 账号打开 [开发者后台](https://chrome.google.com/webstore/devconsole)。账号要开两步验证。没注册过就接受协议并付一次性 $5。
2. 点 New item，上传 `chrome/release/sayease-<版本>.zip`。不要点 Submit for review。
3. 按 `chrome/store/listing.md` 填 Store listing、Privacy 和 Distribution。可见性选 **Unlisted**。隐私政策填 https://gist.github.com/Jayflow1211/92a0f569f464f60836f8415a4b46e81b 。不要勾“含应用内购买”，因为收款方还没接上。
4. 在后台手动发布这一版一次。API 会沿用这次选好的可见性；如果之后只在网页上改可见性、却没有手动发布过，接口会拒绝发布。
5. 记下两个 ID。Publisher ID 在 Publisher、Settings。扩展 ID 在 Package 页，也显示在 `chrome://extensions`。
6. 在 Google Cloud 建一个项目，启用 Chrome Web Store API。OAuth 同意屏幕选 External，把你的邮箱加为测试用户。创建 Web application 客户端，把 `https://developers.google.com/oauthplayground` 加进 Authorized redirect URIs。
7. 打开 [OAuth Playground](https://developers.google.com/oauthplayground)。右上角设置里选 Use your own OAuth credentials，填入客户端 ID 和密钥。Scope 填 `https://www.googleapis.com/auth/chromewebstore`。用商店所有者账号授权，再换成 refresh token。
8. 复制 `chrome/.store.local.example` 为 `chrome/.store.local`，填入客户端 ID、密钥、refresh token、Publisher ID 和扩展 ID。这个文件已忽略，不要提交。

`chrome/.store.local` 的五个名字是 `CHROME_WEBSTORE_CLIENT_ID`、`CHROME_WEBSTORE_CLIENT_SECRET`、`CHROME_WEBSTORE_REFRESH_TOKEN`、`CHROME_WEBSTORE_PUBLISHER_ID`、`CHROME_EXTENSION_ID`。也可以只放在当前终端的环境变量里，不必写进文件。现在这个文件还不存在，商店条目也还没建，所以 `--store` 会在 `Release package is ready` 之后停住。zip 可以拿去后台手工新建第一条。

凭证齐全之后，用上一节的 `--store` 命令发后续版本。每次上传前把 `chrome/static/manifest.json` 的 `version` 加一。版本没变，商店会拒绝这个包。当前包是 `chrome/release/sayease-1.1.2.zip`。

结账不再使用静态收款链接。`wrangler.toml` 里没有三档 `CHECKOUT_` 时，脚本只上传草稿，不提交审核。审核通过后，已安装用户会自动更新。可见性保持第一次手动发布时的 Unlisted。

## 不要做的事

- 不要把 Groq key、`IP_SALT`、webhook 密钥、OAuth 客户端密钥或 refresh token 写进仓库或安装包。
- 收款方还没定。不要勾选应用内购买，也不要让脚本提交审核。
- 不要在描述里写还不能完成的收款，或声称支持 Gmail 正文和 Google Docs。
