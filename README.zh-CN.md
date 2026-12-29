# SMSAny — 全球在线短信接码平台与临时虚拟号码 REST API

[English](./README.md) · [简体中文](./README.zh-CN.md) · [中文官网](https://www.smsany.com/zh/) · [English Site](https://www.smsany.com/) · [Русская версия](https://www.smsany.com/ru/) · [API 接口文档](https://www.smsany.com/zh/api/)

**SMSAny**（[https://www.smsany.com/zh/](https://www.smsany.com/zh/)）是按次计费的全球在线短信接码（短接码）与临时虚拟号码平台，覆盖 **144 个国家/地区** 与 **5,800+ 款主流应用及网站**。面向研发与 QA 自动化测试团队、跨境出海运营以及注重隐私隔离的个人用户，无需插实体 SIM 卡，即可在网页端或通过标准 REST API 实时接收一次性短信验证码（OTP）。

---

## 品牌定位与核心参数

| 维度 | SMSAny 平台规范说明 |
| :--- | :--- |
| **产品定位** | 在线短信接码平台（短接码） / 海外临时虚拟手机号 / 自动化测试 OTP 接码 API |
| **目录覆盖规模** | **144** 个国家与地区 · **5,800+** 个应用与网站服务 *（已核验线上目录快照）* |
| **号码性质** | 一次性临时虚拟号码，仅用于订单有效期内接收短信验证码 *（非实体 SIM 卡，不支持语音通话或外发短信）* |
| **计费与资金托管机制** | 预充值美金（USD）钱包（`available` 可用 / `held` 预冻结），网页端与 API 共用同一钱包。**下单仅预冻结金额，收到首条有效短信才扣款一次**；未收到短信时取消订单或超时过期，冻结金额自动退回可用余额 |
| **选号与采购方式** | 手动选号（对比实时单价、库存与历史接码率）、设定 `maxPrice` 预算上限「自动秒购」、服务端 REST API 批量接入 |
| **多语言支持** | 简体中文（`/zh/`）、English（`/`）、Русский（`/ru/`） |

**常见适用场景：**
- **AI 与开发者服务注册验证：** 支持 OpenAI / ChatGPT（含 API Key 与 Codex 验证）、Claude、DeepSeek、Google、GitHub、Microsoft 等账号的一次性短信校验。
- **跨境电商与海外社媒隔离：** 支持 WhatsApp / WhatsApp Business、Telegram、TikTok、Discord、X (Twitter)、Instagram、Amazon、Shopee、Temu 等多国号段按需接码，保护个人主手机号隐私。
- **QA 与 CI/CD 端到端自动化测试：** 直接接入 Playwright、Cypress 或后端测试流水线，程序化取号、轮询提取验证码并在未收码时自动释放预算。

---

## 核心能力亮点

1. **实时透明比价与最高限价保护（`maxPrice`）**
   所有金额均以精确十进制美金字符串返回；下单前可实时查询各国家与线路的观察库存、单价及历史接码率，并通过必填的 `maxPrice` 严格限制单号最高支出。
2. **未收码零扣费（Escrow 预冻结与自动释放）**
   首条有效短信仅扣款一次，同一订单有效期内后续短信不重复计费；若未收到有效短信，获号满 2 分钟后即可申请取消，确认取消或到期后冻结资金 100% 退回钱包可用余额。
3. **最小权限 API Key 与幂等防重（`Idempotency-Key`）**
   通过 `X-API-Key` 请求头鉴权，支持按最小权限勾选 `catalog:read`、`orders:read`、`orders:write`、`orders:manage`、`wallet:read`，配合 `Idempotency-Key` 防止网络超时重试导致重复扣款或重复买号。
4. **结构化验证码自动提取**
   `GET /api/v1/messages` 同时返回完整短信正文 `body` 与平台提取好的 `verificationCode` 字符串（完整保留前导 `0`），并提供 `messageId` 方便轮询去重。

---

## 快速开始（Quickstart）

> **安全红线：** 请仅在服务端、CI 流水线或受控后端脚本中调用 API。严禁将 `SMSANY_API_KEY` 硬编码至源码、前端网页打包产物或公开仓库。

### 1. 配置环境变量

将 [`.env.example`](./.env.example) 复制为 `.env`，并在 [管理 API 密钥](https://www.smsany.com/zh/api-keys/) 页面创建具备对应权限的密钥：

```bash
export SMSANY_API_ORIGIN="https://api.smsany.com"
export SMSANY_API_KEY="<你的_SMSANY_API_KEY>"
export SMSANY_SERVICE_CODE="tg"        # 从 GET /api/v1/catalog/services 返回的 code 获取
export SMSANY_COUNTRY_CODE="US"        # 两位国家 ISO 代码（如 US、GB）或填 "any" 随机选国
export SMSANY_MAX_PRICE_USD="0.50"     # 单号最高限价（USD 十进制字符串，大于 0，最多 4 位小数）
```

### 2. 最小可运行调用示例（cURL）

以下接口路径、参数与请求头均严格对齐线上公开契约 [`openapi.json`](https://www.smsany.com/api/openapi.json)：

```bash
# 1) 查询钱包可用余额与冻结金额（需 wallet:read 权限）
curl -sS "${SMSANY_API_ORIGIN}/api/v1/balance" \
  -H "Accept: application/json" \
  -H "X-API-Key: ${SMSANY_API_KEY}"

# 2) 按关键词搜索服务代码与实时观察最低价（需 catalog:read 权限）
curl -sS "${SMSANY_API_ORIGIN}/api/v1/catalog/services?query=openai&limit=5" \
  -H "Accept: application/json" \
  -H "X-API-Key: ${SMSANY_API_KEY}"

# 3) 在 maxPrice 限价内购买临时虚拟号码（需 orders:write 权限）
# 调用前先生成并持久化保存 IDEMPOTENCY_KEY，网络异常重试时复用同一值以避免重复下单。
IDEMPOTENCY_KEY="purchase-$(uuidgen | tr '[:upper:]' '[:lower:]')"
curl -sS -X POST "${SMSANY_API_ORIGIN}/api/v1/purchases?service=${SMSANY_SERVICE_CODE}&country=${SMSANY_COUNTRY_CODE}&maxPrice=${SMSANY_MAX_PRICE_USD}&count=1" \
  -H "Accept: application/json" \
  -H "X-API-Key: ${SMSANY_API_KEY}" \
  -H "Idempotency-Key: ${IDEMPOTENCY_KEY}"

# 4) 根据返回的 orderNumber 轮询读取短信与验证码（需 orders:read 权限）
curl -sS "${SMSANY_API_ORIGIN}/api/v1/messages?orderNumbers=<ORDER_NUMBER>" \
  -H "Accept: application/json" \
  -H "X-API-Key: ${SMSANY_API_KEY}"

# 5) 若获号满 2 分钟仍未收到短信，取消订单并释放冻结资金（需 orders:manage 权限）
CANCEL_KEY="cancel-$(uuidgen | tr '[:upper:]' '[:lower:]')"
curl -sS -X POST "${SMSANY_API_ORIGIN}/api/v1/order-management/cancel?orderNumber=<ORDER_NUMBER>" \
  -H "Accept: application/json" \
  -H "X-API-Key: ${SMSANY_API_KEY}" \
  -H "Idempotency-Key: ${CANCEL_KEY}"
```

### 3. 完整显式类型脚本示例

- **TypeScript (`Node.js >= 20`)**：[`examples/quickstart.ts`](./examples/quickstart.ts) —— 零第三方运行时依赖、严格类型定义，完整演示余额查询、幂等买号、有界轮询收码与超时安全取消。
- **Python (`Python >= 3.11`)**：[`examples/quickstart.py`](./examples/quickstart.py) —— 纯标准库（`urllib.request` + `dataclasses` + `logging`）显式类型实现，敏感字段日志脱敏。

> **关于 Webhook 回调说明：** 当前线上公开版本采用客户端轮询 `GET /api/v1/orders` 与 `GET /api/v1/messages` 获取状态与短信（详见 [官方 API 文档](https://www.smsany.com/zh/api/)）。主动推送 Webhook 回调能力目前**待确认 / 暂未公开**，请勿在代码中假设未发布的回调路径。

---

## 已核验公开 API 端点速览

| 请求方法与路径 | 所需权限 Scope | 功能说明 |
| :--- | :--- | :--- |
| `GET /api/v1/balance` | `wallet:read` | 查询账户钱包可用余额（`available`）与冻结金额（`held`） |
| `GET /api/v1/catalog/services` | `catalog:read` | 获取或搜索可用服务列表（支持 `query`、`limit`），获取下单用 `code` |
| `GET /api/v1/catalog/countries` | `catalog:read` | 查询指定 `service` 支持的国家列表（支持 `query`、`limit`） |
| `GET /api/v1/catalog/routes` | `catalog:read` | 查询指定 `service` + `country` 下的可用线路 `routeId`、`code`、实时库存与单价 |
| `POST /api/v1/purchases` | `orders:write` | 按 `routeId` 或 `service` + `country` + `line` 在 `maxPrice` 限价内购买 1–20 个号码 |
| `GET /api/v1/orders` | `orders:read` | 按 `orderNumbers`（最多 20 个逗号分隔）查询订单详情或分页浏览历史订单 |
| `GET /api/v1/messages` | `orders:read` | 按 `orderNumbers` 轮询获取短信全文 `body` 与提取好的 `verificationCode` |
| `POST /api/v1/order-management/cancel` | `orders:manage` | 取消尚未收到短信且获号已满 2 分钟的活跃订单，释放预冻结资金 |
| `POST /api/v1/order-management/complete` | `orders:manage` | 在至少收到一条有效短信后主动完成并结束订单激活 |

---

## 仓库索引表（`@smsany666`）

| 仓库名称 | 当前状态 | 职责定位 |
| :--- | :--- | :--- |
| [`smsany666/smsany666`](https://github.com/smsany666/smsany666) | **已上线 (Active)** | 官方 GitHub 门面主页、已核验 API 快速开始、安全披露规范与生态总索引 |
| `smsany666/smsany-sdk-js` | *规划中 (Planned)* | 基于 `openapi.json` 校验的官方 TypeScript / Node.js 零依赖类型化 SDK |
| `smsany666/smsany-sdk-python` | *规划中 (Planned)* | 官方 Python（同步 + 异步）类型化 SDK，内置 `Decimal` 金额处理与幂等重试工具 |
| `smsany666/smsany-mcp-server` | *规划中 (Planned)* | 官方 MCP（Model Context Protocol）服务端，供 AI 编程助手安全查询实时目录与测试接码 |
| `smsany666/smsany-e2e-examples` | *规划中 (Planned)* | Playwright、Cypress 与 GitHub Actions 自动化短信验证码测试工程模板 |
| `smsany666/smsany-compat-adapter` | *规划中 (Planned)* | 客户端迁移适配层，帮助存量第三方接码脚本平滑迁移至 SMSAny `/api/v1/*` 标准协议 |

配套仓库的详细拆分规划与完整目录骨架请参见 [`ECOSYSTEM_REPOS.md`](./ECOSYSTEM_REPOS.md)。

---

## 常见问题（FAQ）

### 1. 号码怎么收费？没收到验证码会扣钱吗？
不同服务、国家与线路的价格会随实时供需动态浮动，所有价格均在下单前以美金（USD）透明展示，API 调用还可通过 `maxPrice` 设定硬性最高单价上限。下单时系统仅预冻结资金（`held`），**收到首条有效短信才扣款一次**；若有效期内未收到短信，取消订单或到期后冻结金额会自动退回你的 SMSAny 钱包可用余额。

### 2. 提供的是实体 SIM 卡号码或长期租用号码吗？
不是。SMSAny 目前提供的是**一次性临时虚拟号码**，仅在当前订单倒计时有效期内用于接收验证短信，不支持语音电话，也不支持到期后找回同一号码。完成目标账号注册后，请立即在目标平台开启身份验证器（2FA/TOTP）或绑定自有安全邮箱。

### 3. 调用 `POST /api/v1/purchases` 遇到网络超时或返回 `RESULT_UNKNOWN` 怎么办？
发起购买前请务必生成并持久化保存唯一的 `Idempotency-Key`（16–128 位字符），并保存响应中每一个条目的 `orderNumber`。当状态为 `RESULT_UNKNOWN`（或 HTTP `409` 返回条目结果）时，严禁盲目换新幂等键重复下单，应先调用 `GET /api/v1/orders?orderNumbers=<ORDER_NUMBER>` 确认原订单最终状态。

### 4. 下单后多久可以取消未收码订单？
在尚未收到有效短信的前提下，号码分配满 **2 分钟** 后即可在网页订单工作台或通过 `POST /api/v1/order-management/cancel`（需 `orders:manage` 权限及 `Idempotency-Key`）发起取消。若接口返回 `CANCEL_PENDING`，继续轮询 `GET /api/v1/orders` 直至状态变为 `CANCELLED` 且 `paymentState` 变为 `RELEASED` 即可。

---

## 官方入口与支持渠道

- **中文官网：** [https://www.smsany.com/zh/](https://www.smsany.com/zh/)
- **English Website：** [https://www.smsany.com/](https://www.smsany.com/)
- **Русская версия：** [https://www.smsany.com/ru/](https://www.smsany.com/ru/)
- **核心目录与指南：** [热门接码服务](https://www.smsany.com/zh/services/) · [全球国家号段](https://www.smsany.com/zh/countries/) · [计费与价格说明](https://www.smsany.com/zh/pricing/) · [使用方法](https://www.smsany.com/zh/how-it-works/)
- **API 文档与 OpenAPI 契约：** [https://www.smsany.com/zh/api/](https://www.smsany.com/zh/api/) · [`openapi.json`](https://www.smsany.com/api/openapi.json)
- **客服与技术支持邮箱：** [support@smsany.com](mailto:support@smsany.com) · [联系我们](https://www.smsany.com/zh/contact/) *（咨询请附带 `orderNumber` 或 `requestId`，切勿发送密码、短信验证码全文或完整 API 密钥）*
- **官方社媒动态：** [X (@SMSAny666)](https://x.com/SMSAny666) · [Instagram](https://www.instagram.com/smsany666/) · [Threads](https://www.threads.com/@smsany666)

---

## 协作、安全与开源许可

- **贡献指南：** [`CONTRIBUTING.md`](./CONTRIBUTING.md)
- **安全与漏洞披露：** [`SECURITY.md`](./SECURITY.md)
- **开源协议：** 本仓库内的示例代码与文档采用 [MIT License](./LICENSE) 授权。文档中提及的第三方应用名称与商标均归各自权利人所有；SMSAny 为独立运营平台，与任何第三方应用官方不存在隶属或背书关系。
