# SayEase 订阅取消业务流程与时序图

本文档详细说明 SayEase 商业化体系中，**立即取消（Cancel Now）**与**当前计费周期结束时取消（Cancel at End of Billing Period）**两种退订场景的组件交互、Webhook 事件流转以及核心业务逻辑。

---

## 1. 核心组件概览

| 组件 | 项目对应实例 | 核心职责 |
| :--- | :--- | :--- |
| **用户 / 管理员** | 订阅用户 / Paddle 商家后台 | 发起退订操作（用户通过账单门户，商家通过 Paddle 后台） |
| **Paddle** | Paddle Billing (Live) | 维护订阅生命周期，按状态变化向后端推送带签名的 Webhook 事件 |
| **Cloudflare Worker** | `sayease-api` | 提供 `/v1/webhooks/paddle` 接收并验签回调；提供 `/v1/status` 供插件查询权益 |
| **Cloudflare D1** | `sayease`（绑定名 `DB`） | 持久化存储 `install_id` 对应的订阅状态、Pro 有效期与免费时长消耗 |
| **Chrome 插件** | SayEase Side Panel | 携带 `x-install-id` 轮询或刷新状态，动态切换 Pro / Free 界面 |

---

## 2. 场景一：立即取消（Cancel Now）

### 适用场景
* 开发者上线前的测试单清理。
* 触发 14 天退款保障并全额退款后的权限立即回收。
* 异常订单或风控封禁场景。

### 时序图

```mermaid
sequenceDiagram
    autonumber
    actor Admin as 商家/管理员
    participant Paddle as Paddle Billing
    participant Worker as Cloudflare Worker<br/>(sayease-api)
    participant D1 as Cloudflare D1<br/>(DB)
    participant Ext as Chrome 插件<br/>(Side Panel)

    Admin->>Paddle: 在后台选择 "Now" 并点击 Cancel subscription
    activate Paddle
    Paddle->>Paddle: 立即将订阅状态置为 canceled
    Paddle->>Worker: POST /v1/webhooks/paddle<br/>(Event: subscription.canceled + Paddle-Signature)
    activate Worker
    Worker->>Worker: 使用 PADDLE_WEBHOOK_SECRET 校验签名
    Worker->>D1: UPDATE 订阅记录<br/>(status = 'canceled', 回收 Pro 权益)
    activate D1
    D1-->>Worker: 更新成功
    deactivate D1
    Worker-->>Paddle: 返回 200 OK
    deactivate Worker
    deactivate Paddle

    Note over Ext: 用户刷新或重新打开 Side Panel
    Ext->>Worker: GET /v1/status<br/>(Header: x-install-id)
    activate Worker
    Worker->>D1: 查询该 install_id 的有效权益
    activate D1
    D1-->>Worker: 返回非 Pro 状态及剩余免费时长
    deactivate D1
    Worker-->>Ext: JSON (isPro: false, freeSecondsLeft: ...)
    deactivate Worker
    Ext->>Ext: 界面从 "SayEase Pro" 立即回退为 "Free minutes" + Upgrade 按钮
```

### 业务逻辑说明
1. **即时终结**：Paddle 不会等待当前计费周期结束，直接将订阅状态切换为 `canceled`，并停止后续扣款计划。
2. **Webhook 推送与验签**：Paddle 立即推送 `subscription.canceled` 事件到 `sayease-api`。Worker 必须先校验 `Paddle-Signature`，防止恶意伪造退订请求。
3. **权限秒回收**：Worker 根据报文中的 `subscription_id` 或 `custom_data.install_id` 定位 D1 数据库记录，立即撤销 Pro 标识，并返回 `200 OK` 确认签收。
4. **客户端无感同步**：插件下次请求 `/v1/status` 时，实时拿到降级后的状态，UI 立即切回免费版视图。

---

## 3. 场景二：当前计费周期结束时取消（Cancel at End of Billing Period）

### 适用场景
* **正式上线后最常见的用户自助退订模式**：用户在 Paddle Customer Portal 中取消自动续费。
* 遵循 SaaS 行业标准：用户已为当月付费，因此在当前计费周期结束前仍应享有完整的 Pro 权益，到期后再自动回收。

### 时序图

```mermaid
sequenceDiagram
    autonumber
    actor User as 订阅用户
    participant Paddle as Paddle Billing
    participant Worker as Cloudflare Worker<br/>(sayease-api)
    participant D1 as Cloudflare D1<br/>(DB)
    participant Ext as Chrome 插件<br/>(Side Panel)

    rect rgb(240, 248, 255)
        Note over User, Ext: 阶段一：用户发起取消（当前周期内继续保留 Pro 权益）
        User->>Paddle: 在账单门户点击 "Cancel subscription"
        activate Paddle
        Paddle->>Paddle: 订阅仍为 active，但写入<br/>scheduled_change.action = 'cancel'<br/>effective_at = 周期结束时间
        Paddle->>Worker: POST /v1/webhooks/paddle<br/>(Event: subscription.updated)
        activate Worker
        Worker->>Worker: 校验 Paddle-Signature
        Worker->>D1: 更新订阅元数据（可选：标记待取消）<br/>保持 Pro 权益有效至 current_billing_period.ends_at
        activate D1
        D1-->>Worker: 更新成功
        deactivate D1
        Worker-->>Paddle: 返回 200 OK
        deactivate Worker
        deactivate Paddle

        Ext->>Worker: GET /v1/status (期间用户正常使用)
        Worker->>D1: 查询权益（仍在有效期内）
        D1-->>Worker: 返回 Pro 状态
        Worker-->>Ext: JSON (isPro: true, activeUntil: 周期结束时间)
        Ext->>Ext: 继续显示 "SayEase Pro (Active until ...)"
    end

    rect rgb(255, 245, 245)
        Note over Paddle, Ext: 阶段二：计费周期到期（系统自动终止并回收权益）
        Paddle->>Paddle: 到达 effective_at 时间点<br/>不发起续费扣款，状态变更为 canceled
        activate Paddle
        Paddle->>Worker: POST /v1/webhooks/paddle<br/>(Event: subscription.canceled)
        activate Worker
        Worker->>Worker: 校验 Paddle-Signature
        Worker->>D1: UPDATE 订阅记录<br/>(status = 'canceled', 回收 Pro 权益)
        activate D1
        D1-->>Worker: 更新成功
        deactivate D1
        Worker-->>Paddle: 返回 200 OK
        deactivate Worker
        deactivate Paddle

        Note over Ext: 到期后用户打开 Side Panel
        Ext->>Worker: GET /v1/status (Header: x-install-id)
        Worker->>D1: 查询权益（已失效）
        D1-->>Worker: 返回非 Pro 状态
        Worker-->>Ext: JSON (isPro: false, freeSecondsLeft: ...)
        Ext->>Ext: 界面自动回退为 "Free minutes" + Upgrade 按钮
    end
```

### 业务逻辑说明
1. **阶段一（预约取消，权益保留）**：
   * 用户取消订阅时，Paddle 不会立刻发 `subscription.canceled`，而是发送 `subscription.updated`，并在载荷中附带 `scheduled_change: { action: "cancel", effective_at: "..." }`。
   * 此时 `status` 依然是 `active`。Worker 收到后**不应回收权限**，只需同步到期时间（或记录取消预约标记），确保用户在已付费周期内正常使用 Pro 功能。
   * 如果用户在到期前反悔并点击恢复订阅，Paddle 会再次发送 `subscription.updated` 且 `scheduled_change` 变为 `null`。
2. **阶段二（周期到期，正式回收）**：
   * 到达 `effective_at` 时间点时，Paddle 不再触发续费扣款，而是自动将订阅置为 `canceled`，并推送 `subscription.canceled` Webhook。
   * Worker 收到该事件后，才真正执行 D1 数据库的权限回收逻辑，与“立即取消”的收尾动作完全一致。

---

## 4. 两种取消模式核心差异对比

| 对比维度 | 立即取消（Cancel Now） | 到期结束时取消（End of Billing Period） |
| :--- | :--- | :--- |
| **常见触发方** | 商家后台操作 / 退款触发 | 用户在账单门户自助退订 |
| **触发的 Webhook** | 直接触发 `subscription.canceled` | 先触发 `subscription.updated`，到期时再触发 `subscription.canceled` |
| **D1 权限回收时机** | 收到通知后**立即回收** | 保持有效，直到计费周期结束收到 `canceled` 时**到期回收** |
| **期间用户可否反悔** | 不可恢复，需重新下单订阅 | 到期前可在门户一键撤销取消计划 |
| **Side Panel 展示** | 刷新后立刻切回免费版 | 到期前持续显示 `Active until <日期>`，到期后切回免费版 |

---

## 5. 工程实现关键注意点

* **幂等性处理**：Paddle 在网络抖动时会重试推送相同的 Webhook 事件。Worker 更新 D1 时应基于 `subscription_id` 做幂等更新（如 `UPDATE ... WHERE subscription_id = ?`），避免重复消费导致数据异常。
* **快速返回 `200 OK`**：`/v1/webhooks/paddle` 接口在完成验签和 D1 写入后应尽快返回 `200 OK`，避免超时触发 Paddle 的重试机制。
* **双保险校验**：在 `/v1/status` 查询接口中，除了判断 `status == 'active'`，也可以结合 `current_billing_period_ends_at`（或 `active_until`）与当前时间做兜底校验，防止极端情况下漏收 Webhook 导致权益永久滞留。