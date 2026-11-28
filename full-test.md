# 全量测试

项目根目录：`D:\workspace\indie\sayease`。发布包：`chrome/release/sayease-<version>.zip`。

Paddle Sandbox，没有真实扣款。最近一次人工测试：2026-11-26。商店安装这轮跳过。

主路径已经走通。结账邮箱会在 `transaction.completed` 后写入安装记录，侧边栏头像改为邮箱首字。

| 结果 | 数量 |
|---|---|
| 通过 | 9 |
| 跳过 | 1 |
| 未测 | 6 |

## 进度

| 步骤 | 检查项 | 方法 | 结果 | 记录 |
|---|---|---|---|---|
| 1 | 从 Chrome 商店安装 | 这轮不测 | 跳过 | 商店条目还没建 |
| 2 | 本地加载 `sayease-1.1.2` | 在 `chrome://extensions` 加载已解压的 `D:\workspace\indie\expo-go\sayease-1.1.2` | 通过 | 2026-11-24。扩展 ID `mgpnobamedfpgiofplggfjpeakdgkcnl` |
| 3 | 安装后自动打开麦克风设置页，写明 30 分钟免费、不注册、没有 Groq key | 这次没有做 | 未测 | 开发构建的端到端测试通过，人工安装没有记录这一页 |
| 4 | 允许麦克风 | 这次没有做 | 未测 | 人工记录没有。端到端测试通过 |
| 5 | 新安装第一次打开侧边栏是 30 of 30 min left | 这次没有做 | 未测 | 没有截图 |
| 6 | 录音写入输入框，剩余分钟下降 | 在网页输入框点绿色圆点，再点麦克风，说完再点一次停止。然后看侧边栏 | 通过 | 2026-11-24 侧边栏为 29 of 30 min left |
| 7 | 只剩几秒时这次录音仍成功；再点麦克风不再录音，侧边栏出现 You've used your 30 free minutes 和 Upgrade | Pro 状态下用扩展 Service Worker 控制台执行 `chrome.storage.local.get("installId")` 得到编号。在 `server` 目录执行 `npx wrangler d1 execute sayease --remote --command "UPDATE installs SET plan = 'free', pro_until = NULL, used_seconds = 1790 WHERE id = '…';"`。关掉侧边栏再打开。在 Google 搜索框录音一次，再录一次 | 通过 | 2026-11-25。安装 `eaefd337-1fd1-4f6e-8486-2b5638c875f7`。侧边栏先显示 0 of 30 min left（还剩 10 秒，整分钟向下取整）。第一次录音写入搜索框。再录一次后出现用完提示和 Upgrade |
| 8 | Upgrade 打开 `pricing.html`，三档 $8.49 / $82 / $260 | 在用完提示或免费额度卡片上点 Upgrade，看新标签页的三个价格 | 通过 | 2026-11-24 与 2026-11-25 都打开了定价页 |
| 9 | 选择 Monthly，打开 Paddle Test Mode 结账 | 在定价页点 Monthly 的 Choose this plan | 通过 | 2026-11-24 交易 `txn_01m86jxjbf5xyp98t0fmaqc8b`，Test Mode，US$8.49/月。2026-11-25 再次付成 |
| 10 | 拒付卡 `4000 0000 0000 0002`，英文姓名 | 结账页国家选过中国。姓名先填中文，被要求改成英文。卡号用拒付卡，有效期用未来日期，然后提交 | 通过 | 2026-11-24。中文姓名不能通过。改成英文后银行拒绝，侧边栏仍是 29/30 |
| 11 | 成功卡 `4242 4242 4242 4242` 后侧边栏显示 SayEase Pro | 同一结账页把卡号换成成功卡，英文姓名，未来有效期，提交。看 Paddle 成功画面和侧边栏 | 通过 | 2026-11-24 成功画面出现时侧边栏仍是 29/30；服务端已是 Pro，到期 2026-12-24。2026-11-25 成功画面和侧边栏同时是 Pro，Active until Dec 25, 2026 |
| 12 | Pro 之后再录一段，文字写入输入框 | 侧边栏已显示 SayEase Pro 时，在 Google 搜索框再录一次 | 通过 | 2026-11-25。搜索框写入「我再来测试一下，现在我已经买了会员，并且显示目前的充值可以激活到12月25号」。侧边栏保持 SayEase Pro |
| 13 | 退款或取消后收回 Pro，已用掉的免费分钟不恢复 | 见下面的「步骤 13」。当前安装 `eaefd337-1fd1-4f6e-8486-2b5638c875f7` 是 Pro，订阅 `sub_01m89dtvvcynqad9mbjyjzj4fq`。`paddle_transaction_id` 为空 | 未测 | 通知模拟曾把测试编号 `00000000-0000-4000-8000-000000000001` 从 Pro 收回。不是这次月付 |
| 14 | 卸掉再安装得到新编号；旧 Pro 不会自动跟着走 | 这次没有做 | 未测 | 找回 Pro 的方式还没定 |
| 15 | 到期续费扣款失败后不再是 Pro，并向用户邮箱发送续费通知 | 安装须已是月付或年付 Pro。邮箱来自该安装付款时的 `transaction.completed`，不在 SayEase 里另填。对订阅做一次续费扣款失败。关掉侧边栏再打开。再用 `GET /v1/status` 核对 | 未测 | 收回 Pro 和发信还没实现。2026-11-26 这次安装的 `email` 已由结账通知写入 |
| 16 | 付款成功后把结账邮箱写入安装记录，侧边栏头像显示邮箱首字 | 把安装改回免费但保留 `used_seconds`。重新打开侧边栏，从 Upgrade 完成一笔 Sandbox 月付。查 `email`，再在 `chrome://extensions` 重新加载扩展后打开侧边栏，悬停头像 | 通过 | 2026-11-26。安装 `eaefd337-1fd1-4f6e-8486-2b5638c875f7` 回到 `pro`，`used_seconds` 仍为 1828。`email` 已写入，`paddle_customer_id` 为 `ctm_01m86jy8ytkdnyht66qx4xqkfy`，`paddle_price_id` 为月付价格，`paddle_transaction_id` 为 `txn_01m8by31qnfpz5f0bwgs2jptyv`，订阅换为 `sub_01m8by4h763ftj4x7hxy9g3rfa`。头像测试通过 |

30 分钟是这个安装的总计，不按天重置。侧边栏按整分钟向下取整，所以 `used_seconds = 1790` 时显示 0 of 30 min left，但这次录音仍允许。每天 60 分钟是同一个 IP 下免费安装的合计上限，这轮没有测。

## 步骤 13

先测取消。这笔安装的 `subscription_id` 有值，`paddle_transaction_id` 是空的。`subscription.canceled` 用订阅编号查找。退款通知要状态是 `approved`，并且带这个 `sub_` 编号，才会查到同一行。只带交易编号的退款对不上。

1. 在 `server` 目录记下现在的已用秒数，退款或取消不会改这个数：

```powershell
npx wrangler d1 execute sayease --remote --command "SELECT id, plan, pro_until, used_seconds, subscription_id, paddle_transaction_id FROM installs WHERE id = 'eaefd337-1fd1-4f6e-8486-2b5638c875f7';"
```

2. 这一步是卖家在 Paddle Sandbox 后台把订阅 `sub_01m89dtvvcynqad9mbjyjzj4fq` 立即取消，用来马上收到 `subscription.canceled`。扩展里没有取消按钮。用户平时不走这个后台。
3. 关掉 SayEase 侧边栏再打开。预期不再显示 SayEase Pro。这次录音已经把免费秒数用过 1800，应看到 You've used your 30 free minutes 和 Upgrade，而不是 30 of 30 min left。
4. 再执行上面的 SELECT。`used_seconds` 应与第 1 步相同。`plan` 列仍可能是 `pro`，因为收回时写的是 `pro_until` 为当前时间。侧边栏以 `pro_until` 是否已过为准。
5. 退款可以在取消之后做，用来看通知是否发出。Sandbox 里退款可能要等大约 10 分钟才变成 `approved`。Pro 若已在第 3 步收回，退款不会再让侧边栏变化一次。

## 还没做

- 步骤 3、4、5：全新安装的第一屏。
- 步骤 13：按上面的步骤做完再改结果。
- 步骤 14：重装后的 Pro。
- 步骤 15：续费失败收回 Pro，并发送续费邮件。取消入口还没做，扩展里先不提供取消。邮箱已能从结账通知写入。
- 安装密钥、结账限流、未付款结账复用还没实现，不在上表里。
