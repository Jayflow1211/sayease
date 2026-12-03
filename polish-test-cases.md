# SayEase v1.1.4 润色功能测试数据集

用于快速手工验收 `✦` 润色菜单的 **`Proofread`**、**`Email`**、**`Shorter`**、**`My Style`（占位）**、**手动重选** 与 **`↩` 撤销** 效果。建议在 **Gmail 正文**、**ChatGPT / Claude 输入框**、**普通 `<textarea>`** 分别测试。

---

## 1. Proofread（纠错、同音词修复、标点与语法）

### 中文（含典型 Whisper 同音错字、口头词、半角标点）
```text
呃大家好,今天是我居家隔离的第16天,如果不出意外的话明天肯定要解放放置了,我肯定要回去工作了.之前不管是赔钱货产了还是变黄了疫情了,我都没有停下来,但是最近发现我妹妹拍视频带来的预料是我三百倍,真的百思不得其解.
```
* **验收要点**：`解放放置` → `解封`、`货产了` → `破产了`、`变黄了` → `变阳了`、`预料` → `流量`；去掉 `呃`；英文半角 `,.` 全部改为全角 `，。`；保留说话人口吻和原意。

### English（ASR 同音词、口头词、语法与标点）
```text
um hey team i wanted to give a quick update on the CES chrome extension we finished testing the paddle web hook yesterday and their are no major bugs left, uh please let me know if your free at 3 pm to review the final launch check list
```
* **验收要点**：`their are` → `there are`、`your free` → `you're free`、`web hook` → `webhook`、`check list` → `checklist`；去掉 `um / uh`；补全句首大写与标点；保留原意。

---

## 2. Email（口语草稿 → 礼貌分段邮件）

### 中文
```text
王总你好 刚才看了一下下周的产品发布排期 咱们原本定在周二下午三点开评审会 但是设计这边还需要多一天改最后的落地页 所以我想问下能不能改到周三下午三点 改完我会把最新的上线检查清单发您邮箱 看看这个时间您方便吗 谢谢 小沈
```
* **验收要点**：拆分为称呼（`王总，您好：`）+ 正文分段（改期原因 + 新时间建议 + 发送检查清单）+ 礼貌落款（`小沈`），全角中文标点，可直接发送。

### English
```text
hi alex thanks for sending over the feedback yesterday i think we should move tomorrows launch review to 3 pm so design has enough time to finish the onboarding screens ill send the updated rollout checklist right after lunch let me know if that still works on your end best jordan
```
* **验收要点**：自动分成 `Hi Alex,` / 清晰正文段落 / `Best,\nJordan`；修复 `tomorrows` → `tomorrow's`、`ill` → `I'll`；语气礼貌专业。

---

## 3. Shorter（砍掉啰嗦口水话，保留全部关键事实与数字）

### 中文
```text
其实我今天想跟大家同步一下关于咱们新版本上线的事情，就是说经过这几天不断地反复测试，我们已经基本上把所有的支付回调接口还有数据库统计的问题全都已经彻底修好了，然后目前来看的话没有任何阻塞发布的大问题了，所以我个人觉得我们完全可以按照原来的计划在明天上午十点准时把新版本正式发布出去。
```
* **验收要点**：字数明显压缩（约 40%–60%），但完整保留 `支付回调`、`数据库统计`、`无阻塞问题`、`明天上午十点准时发布`。

### English
```text
So basically I just wanted to reach out and let everyone know that after spending the past few days doing a whole bunch of testing and double checking everything, we have finally managed to fix all of the checkout webhook issues as well as the analytics tracking bugs, and right now there don't seem to be any major blockers left at all, so I think we are totally good to go ahead and ship the new version on schedule tomorrow at 10 AM.
```
* **验收要点**：压缩为 1–2 句干净直接的同步，保留 `checkout webhook`、`analytics tracking`、`no blockers`、`tomorrow at 10 AM`。

---

## 4. 交互边界快速核对表

- [ ] **默认选中刚生成内容**：语音听写写入后，点 `mic` 下方 `✦`，自动高亮刚写入的那一段。
- [ ] **手动重选**：菜单展开状态下，用鼠标只划选其中半句，高亮实时切到这半句，点 `Shorter` 后仅替换这半句。
- [ ] **My Style 占位入口**：点击 `My Style (Soon)`，底部显示 `My Style is coming soon.`，不报错、不清选区。
- [ ] **撤销闭环**：替换完成后点击 `✦` 下方弹出的 `↩`（或 `Ctrl + Z`），原文完整恢复。
- [ ] **长文本保护**：选中超过 2,500 字点击润色，应友好提示选择更短片段而非静默失败。
