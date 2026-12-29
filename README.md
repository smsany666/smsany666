# SMSAny — Virtual Numbers for Online SMS Verification & OTP Automation

[English](./README.md) · [简体中文](./README.zh-CN.md) · [Official Website](https://www.smsany.com/) · [中文官网](https://www.smsany.com/zh/) · [Русская версия](https://www.smsany.com/ru/) · [API Docs](https://www.smsany.com/api/)

**SMSAny** ([https://www.smsany.com/](https://www.smsany.com/)) is a pay-per-use online SMS verification platform providing temporary virtual phone numbers across **144 countries/regions** and **5,800+ online services**. Built for developers, QA automation teams, cross-border operators, and privacy-conscious users, SMSAny delivers one-time verification codes (OTPs) in the browser or over a scoped REST API without exposing a personal SIM card.

---

## Brand Positioning & When to Use SMSAny

| Dimension | SMSAny Specification |
| :--- | :--- |
| **Product Category** | Online SMS verification platform / temporary virtual phone numbers / OTP testing API |
| **Coverage Snapshot** | **144** countries/regions · **5,800+** supported apps & websites *(verified catalog snapshot)* |
| **Number Type** | Temporary, one-time virtual numbers for inbound SMS verification *(not physical SIM cards; no voice calls or outbound SMS)* |
| **Billing & Escrow Model** | Prepaid USD wallet (`available` / `held`). Funds are reserved on order and **captured only when a valid SMS arrives**; eligible cancellations or expiries without SMS automatically release held funds back to `available` balance |
| **Purchase Modes** | Manual route selection (compare live price, stock & historical delivery rate), Auto-Buy within a `maxPrice` cap, and REST API |
| **Supported Languages** | English (`en-US`), Simplified Chinese (`zh-CN`), Russian (`ru-RU`) |

**Typical Use Cases:**
- **QA & CI/CD E2E Testing:** Automate sign-up, login, and OTP verification flows in Playwright, Cypress, or backend integration suites.
- **Account Privacy Isolation:** Complete one-time SMS verification on third-party websites and apps (AI tools, messaging apps, e-commerce, social platforms) without exposing a personal mobile number.
- **Multi-Region Product Validation:** Test localized onboarding flows across North America, Europe, Asia-Pacific, Latin America, and the Middle East.

---

## Core Capabilities

1. **Transparent Live Pricing & Delivery Metrics**
   Compare real-time USD prices (returned as exact decimal strings), observed stock counts, and supplier historical delivery rates across multiple lines before placing an order. Enforce strict per-number budget caps via `maxPrice`.
2. **Risk-Free Escrow Hold (`held` -> `CAPTURED` / `RELEASED`)**
   Website and API orders share one unified prepaid wallet. Ordering reserves the amount in `held`; if no valid SMS is delivered within the validity window, cancelling (available 2 minutes after number assignment) or order expiry returns reserved funds to `available` balance.
3. **Scoped, Idempotent Customer REST API**
   Authenticate server-side workloads via `X-API-Key` headers with least-privilege scopes (`catalog:read`, `orders:read`, `orders:write`, `orders:manage`, `wallet:read`) and `Idempotency-Key` protection against duplicate charges on network retries.
4. **Structured OTP Extraction**
   `GET /api/v1/messages` returns both the full `body` and the platform-extracted `verificationCode` string (preserving leading zeros), along with `messageId` for deterministic polling deduplication.

---

## Quickstart

> **Security Note:** Run API calls strictly from server-side or CI environments. Never embed `SMSANY_API_KEY` in browser bundles, mobile clients, or public repositories.

### 1. Configure Environment Variables

Copy [`.env.example`](./.env.example) to `.env` and populate your values from [Manage API Keys](https://www.smsany.com/api-keys/):

```bash
export SMSANY_API_ORIGIN="https://api.smsany.com"
export SMSANY_API_KEY="<YOUR_SCOPED_API_KEY>"
export SMSANY_SERVICE_CODE="tg"        # Obtain exact service code from GET /api/v1/catalog/services
export SMSANY_COUNTRY_CODE="US"        # Two-letter ISO code (e.g. US, GB) or "any"
export SMSANY_MAX_PRICE_USD="0.50"     # Per-number maximum price cap in USD (decimal string)
```

### 2. Minimal Verified REST API Calls (cURL)

All paths, query parameters, and headers below match the live [SMSAny OpenAPI 3.0 specification](https://www.smsany.com/api/openapi.json):

```bash
# 1) Check wallet balance (requires scope: wallet:read)
curl -sS "${SMSANY_API_ORIGIN}/api/v1/balance" \
  -H "Accept: application/json" \
  -H "X-API-Key: ${SMSANY_API_KEY}"

# 2) Search service codes and live observed minimum prices (requires scope: catalog:read)
curl -sS "${SMSANY_API_ORIGIN}/api/v1/catalog/services?query=openai&limit=5" \
  -H "Accept: application/json" \
  -H "X-API-Key: ${SMSANY_API_KEY}"

# 3) Purchase a temporary number within maxPrice (requires scope: orders:write)
# Persist IDEMPOTENCY_KEY before sending so network timeouts can safely retry the same purchase.
IDEMPOTENCY_KEY="purchase-$(uuidgen | tr '[:upper:]' '[:lower:]')"
curl -sS -X POST "${SMSANY_API_ORIGIN}/api/v1/purchases?service=${SMSANY_SERVICE_CODE}&country=${SMSANY_COUNTRY_CODE}&maxPrice=${SMSANY_MAX_PRICE_USD}&count=1" \
  -H "Accept: application/json" \
  -H "X-API-Key: ${SMSANY_API_KEY}" \
  -H "Idempotency-Key: ${IDEMPOTENCY_KEY}"

# 4) Poll inbound SMS messages by orderNumber (requires scope: orders:read)
# Replace <ORDER_NUMBER> with item.orderNumber returned in step 3.
curl -sS "${SMSANY_API_ORIGIN}/api/v1/messages?orderNumbers=<ORDER_NUMBER>" \
  -H "Accept: application/json" \
  -H "X-API-Key: ${SMSANY_API_KEY}"

# 5) Cancel an active order if no SMS arrived >= 2 minutes after assignment (requires scope: orders:manage)
CANCEL_KEY="cancel-$(uuidgen | tr '[:upper:]' '[:lower:]')"
curl -sS -X POST "${SMSANY_API_ORIGIN}/api/v1/order-management/cancel?orderNumber=<ORDER_NUMBER>" \
  -H "Accept: application/json" \
  -H "X-API-Key: ${SMSANY_API_KEY}" \
  -H "Idempotency-Key: ${CANCEL_KEY}"
```

### 3. Typed Runnable Examples

- **TypeScript (`Node.js >= 20`):** [`examples/quickstart.ts`](./examples/quickstart.ts) — Zero-dependency, strictly typed client covering balance check, idempotent purchase, bounded polling, and safe cancellation fallback.
- **Python (`Python >= 3.11`):** [`examples/quickstart.py`](./examples/quickstart.py) — Standard-library-only (`urllib.request` + `dataclasses` + `logging`) typed workflow.

> **Note on Webhooks / Push Callbacks:** SMSAny currently uses client-side polling via `GET /api/v1/orders` and `GET /api/v1/messages` (see [`https://www.smsany.com/api/`](https://www.smsany.com/api/)). Outbound webhook callbacks are **not yet confirmed on production**; do not hardcode assumed webhook endpoints.

---

## Verified API Endpoint Summary

| Method & Path | Required Scope | Purpose |
| :--- | :--- | :--- |
| `GET /api/v1/balance` | `wallet:read` | Read `available` and `held` wallet funds (decimal USD strings) |
| `GET /api/v1/catalog/services` | `catalog:read` | List or search services (`query`, `limit`) and read `code` / `minimumPrice` |
| `GET /api/v1/catalog/countries` | `catalog:read` | List available countries (`service`, `query`, `limit`) |
| `GET /api/v1/catalog/routes` | `catalog:read` | List specific lines (`service`, `country`), `routeId`, line `code`, stock & prices |
| `POST /api/v1/purchases` | `orders:write` | Acquire 1–20 numbers by `routeId` or `service` + `country` + `line` within `maxPrice` |
| `GET /api/v1/orders` | `orders:read` | Query up to 20 `orderNumbers` or paginate account order history |
| `GET /api/v1/messages` | `orders:read` | Poll inbound SMS `body` and extracted `verificationCode` by `orderNumbers` |
| `POST /api/v1/order-management/cancel` | `orders:manage` | Cancel an active order without SMS (after 2-minute post-assignment window) |
| `POST /api/v1/order-management/complete` | `orders:manage` | Complete and close an order after receiving at least one valid SMS |

---

## Repository Index (`@smsany666`)

| Repository | Status | Description |
| :--- | :--- | :--- |
| [`smsany666/smsany666`](https://github.com/smsany666/smsany666) | **Active** | Official organization profile, verified API quickstart, security policy & ecosystem index |
| `smsany666/smsany-sdk-js` | *Planned* | Official zero-dependency TypeScript / Node.js SDK generated & validated from `openapi.json` |
| `smsany666/smsany-sdk-python` | *Planned* | Official typed Python (`sync` + `async`) SDK with decimal money safety and retry/idempotency helpers |
| `smsany666/smsany-mcp-server` | *Planned* | Model Context Protocol (MCP) server enabling AI coding agents to query live catalog & manage test OTP flows safely |
| `smsany666/smsany-e2e-examples` | *Planned* | End-to-end SMS OTP testing templates for Playwright, Cypress, and GitHub Actions CI |
| `smsany666/smsany-compat-adapter` | *Planned* | Client-side migration adapter translating legacy third-party polling scripts to SMSAny's `/api/v1/*` REST contract |

See [`ECOSYSTEM_REPOS.md`](./ECOSYSTEM_REPOS.md) for the full architectural blueprint and directory skeletons of the planned repositories.

---

## Frequently Asked Questions (FAQ)

### 1. How are numbers priced, and when am I charged?
Prices vary dynamically by service, country, and line. All prices are displayed and returned in USD before ordering, and you can enforce a strict ceiling with `maxPrice`. Placing an order places funds on hold (`held`); the charge is captured **once** upon the first valid SMS. If no SMS arrives and the order is cancelled or expires, held funds return to your `available` wallet balance.

### 2. Does SMSAny provide physical SIM cards or long-term numbers?
No. SMSAny provides **temporary, one-time virtual numbers** valid only during the active order countdown for inbound SMS verification. They cannot be renewed long-term and do not support voice calls. For ongoing account access after initial verification, bind an authenticator app (2FA/TOTP) or recovery email you control.

### 3. What should my code do if `POST /api/v1/purchases` times out or returns `RESULT_UNKNOWN`?
Always generate and persist a unique `Idempotency-Key` (`16–128` characters matching `^[A-Za-z0-9._:-]{16,128}$`) **before** calling `POST /api/v1/purchases`, and persist every returned `orderNumber`. If an item returns `RESULT_UNKNOWN` (or HTTP `409` with item details), poll `GET /api/v1/orders?orderNumbers=<ORDER_NUMBER>` to resolve the final status before initiating a new purchase.

### 4. When can an order be cancelled via API or web?
If no valid SMS has arrived, an active order can be cancelled starting **2 minutes after number assignment** via the web order workbench or `POST /api/v1/order-management/cancel` (requires `orders:manage` scope and `Idempotency-Key`). If the response status is `CANCEL_PENDING`, poll `GET /api/v1/orders` until `status` reaches `CANCELLED` and `paymentState` reaches `RELEASED`.

---

## Official Links & Support Channels

- **Website (English):** [https://www.smsany.com/](https://www.smsany.com/)
- **中文官网 (Simplified Chinese):** [https://www.smsany.com/zh/](https://www.smsany.com/zh/)
- **Русская версия (Russian):** [https://www.smsany.com/ru/](https://www.smsany.com/ru/)
- **Service & Country Directories:** [Popular Services](https://www.smsany.com/services/) · [Countries](https://www.smsany.com/countries/) · [Pricing Guide](https://www.smsany.com/pricing/)
- **Interactive API Reference & OpenAPI Spec:** [https://www.smsany.com/api/](https://www.smsany.com/api/) · [`openapi.json`](https://www.smsany.com/api/openapi.json)
- **Customer & Technical Support:** [support@smsany.com](mailto:support@smsany.com) · [Contact Page](https://www.smsany.com/contact/) *(include your `orderNumber` or `requestId`; never send passwords, verification codes, or API keys)*
- **Social Updates:** [X (@SMSAny666)](https://x.com/SMSAny666) · [Instagram](https://www.instagram.com/smsany666/) · [Threads](https://www.threads.com/@smsany666)

---

## Governance & License

- **Contributing:** See [`CONTRIBUTING.md`](./CONTRIBUTING.md)
- **Security & Vulnerability Disclosure:** See [`SECURITY.md`](./SECURITY.md)
- **License:** Code examples and documentation in this repository are licensed under the [MIT License](./LICENSE). Third-party product names and logos referenced in catalog documentation are trademarks of their respective owners; SMSAny is an independent platform and is not affiliated with or endorsed by third-party services.
