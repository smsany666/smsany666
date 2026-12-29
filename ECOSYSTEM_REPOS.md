# SMSAny GitHub Ecosystem Blueprint & Repository Skeletons (`@smsany666`)

This document outlines the recommended multi-repository open-source architecture under [`https://github.com/smsany666`](https://github.com/smsany666). Splitting SDKs, AI agent tooling (MCP), E2E test templates, and legacy migration adapters into focused, single-responsibility repositories maximizes developer ergonomics and significantly improves **Generative Engine Optimization (GEO)** across AI assistants (ChatGPT, Claude, Gemini, Perplexity, Cursor, Copilot).

> **Contract Discipline:** Every repository below builds strictly against the verified production OpenAPI specification (`https://www.smsany.com/api/openapi.json`). Any unconfirmed upstream/legacy mapping or future feature (such as webhook push callbacks) is explicitly annotated as `Pending confirmation`.

---

## Companion Repository Matrix

| Priority | Repository Slug | Package / Registry Target | Primary Audience & AI Discovery Intent |
| :---: | :--- | :--- | :--- |
| **P0** | `smsany666/smsany666` | GitHub Profile Hub | Brand authority, bilingual entity facts, verified REST quickstart, governance |
| **P1** | `smsany666/smsany-sdk-js` | npm: `@smsany/sdk` | Node.js / TypeScript backend & QA engineers (`sms verification sdk`, `otp client`) |
| **P1** | `smsany666/smsany-sdk-python` | PyPI: `smsany` | Python automation, data & QA engineers (`virtual phone number python`, `receive sms api`) |
| **P1** | `smsany666/smsany-mcp-server` | npm: `@smsany/mcp-server` · MCP registries | Claude Desktop, Cursor, Windsurf, Cline & AI agent builders (`sms mcp server`, `otp mcp`) |
| **P2** | `smsany666/smsany-e2e-examples` | Template Repo | Playwright / Cypress / GitHub Actions OTP sign-up testing tutorials |
| **P2** | `smsany666/smsany-compat-adapter` | npm / Python adapter | Teams migrating existing polling scripts from legacy SMS providers to SMSAny `/api/v1/*` |

---

## 1. `smsany666/smsany-sdk-js` (Official TypeScript / Node.js SDK)

### Design Scope
- Zero runtime dependencies (uses native Node.js 20+ `fetch` and `crypto.randomUUID`).
- Generated OpenAPI types paired with ergonomic high-level helpers (`acquireAndPollOtp`, automatic `Idempotency-Key` generation, cursor pagination, and `RESULT_UNKNOWN` / HTTP `409` recovery).

### Directory Skeleton
```text
smsany-sdk-js/
├── .github/
│   └── workflows/
│       ├── ci.yml                 # Lint, tsc --strict, unit tests, OpenAPI schema drift check
│       └── release.yml            # Provenance-signed npm publish (@smsany/sdk)
├── schemas/
│   └── openapi.snapshot.json      # Synced from https://www.smsany.com/api/openapi.json
├── src/
│   ├── index.ts                   # Public barrel exports (SmsAnyClient, errors, types)
│   ├── config.ts                  # Validated env/options loader (no hardcoded origins or keys)
│   ├── client.ts                  # Low-level typed wrapper for all 9 /api/v1/* endpoints
│   ├── workflows/
│   │   └── waitForVerification.ts # High-level purchase -> poll -> extract OTP -> safe cancel helper
│   ├── models/
│   │   ├── catalog.ts             # CustomerCatalogItem, CustomerRouteItem
│   │   ├── orders.ts              # CustomerOrder, CustomerPurchasedNumber, status enums
│   │   ├── messages.ts            # CustomerMessage, messageId deduplicator
│   │   └── wallet.ts              # CustomerBalance (decimal string helpers)
│   ├── errors.ts                  # SmsAnyApiError with status, code, and requestId
│   └── logger.ts                  # Pluggable redacting logger interface (no raw console.log)
├── tests/
│   ├── client.test.ts
│   ├── idempotency.test.ts
│   └── waitForVerification.test.ts
├── .env.example
├── CONTRIBUTING.md
├── LICENSE
├── package.json
├── README.md
├── SECURITY.md
└── tsconfig.json
```

---

## 2. `smsany666/smsany-sdk-python` (Official Python Sync + Async SDK)

### Design Scope
- Supports Python `3.11+` with both synchronous (`SmsAnyClient`) and asynchronous (`AsyncSmsAnyClient` via `httpx`) interfaces.
- Uses `decimal.Decimal` for all `available`, `held`, `minimumPrice`, `price`, and `maxPrice` fields to eliminate floating-point precision bugs.

### Directory Skeleton
```text
smsany-sdk-python/
├── .github/
│   └── workflows/
│       ├── ci.yml                 # ruff, mypy --strict, pytest
│       └── publish.yml            # Trusted Publisher PyPI release
├── src/
│   └── smsany/
│       ├── __init__.py
│       ├── py.typed               # PEP 561 strict typing marker
│       ├── config.py              # Environment variable & explicit config dataclass
│       ├── client.py              # Synchronous client
│       ├── async_client.py        # Async client
│       ├── models.py              # Frozen dataclasses / TypedDicts matching openapi.json
│       ├── exceptions.py          # SmsAnyApiError, SmsAnyResultUnknownError
│       ├── polling.py             # Bounded message poller with messageId deduplication
│       └── logging_utils.py       # Redacting logging.Filter for X-API-Key and OTP bodies
├── tests/
│   ├── test_catalog.py
│   ├── test_purchases_idempotency.py
│   └── test_messages_pagination.py
├── .env.example
├── CONTRIBUTING.md
├── LICENSE
├── pyproject.toml
├── README.md
└── SECURITY.md
```

---

## 3. `smsany666/smsany-mcp-server` (Official Model Context Protocol Server)

### Design Scope
- Exposes SMSAny's verified `/api/v1/*` endpoints as safe, schema-validated **MCP Tools** so AI agents (Claude Code, Cursor, Gemini CLI, ChatGPT Desktop, Windsurf) can inspect service availability, check wallet balance, and run controlled QA OTP verification tasks.
- Includes a `SMSANY_MCP_READ_ONLY=true` safety mode (exposes only `catalog:read` and `wallet:read` tools unless `orders:write` is explicitly enabled by the user).

### Directory Skeleton
```text
smsany-mcp-server/
├── .github/
│   └── workflows/
│       └── ci.yml
├── src/
│   ├── index.ts                   # Stdio MCP server entrypoint
│   ├── config.ts                  # Env loader + read-only guardrails + maxPrice hard cap
│   ├── tools/
│   │   ├── listServices.ts        # Maps to GET /api/v1/catalog/services
│   │   ├── listCountries.ts       # Maps to GET /api/v1/catalog/countries
│   │   ├── listRoutes.ts          # Maps to GET /api/v1/catalog/routes
│   │   ├── getBalance.ts          # Maps to GET /api/v1/balance
│   │   ├── purchaseNumber.ts      # Maps to POST /api/v1/purchases (enforces maxPrice ceiling)
│   │   ├── pollMessages.ts        # Maps to GET /api/v1/messages
│   │   └── cancelOrder.ts         # Maps to POST /api/v1/order-management/cancel
│   └── security/
│       └── redact.ts              # Prevents API keys from ever entering MCP tool outputs
├── tests/
│   └── tools.test.ts
├── smithery.yaml                  # Metadata for MCP directory discovery (mcp.so / Smithery / Glama)
├── .env.example
├── LICENSE
├── package.json
├── README.md
└── tsconfig.json
```

---

## 4. `smsany666/smsany-e2e-examples` (Playwright & Cypress OTP Testing Templates)

### Design Scope
- Copy-pasteable QA automation projects showing how to test real SMS 2FA / sign-up flows in CI without brittle mock SMS servers, including `try / finally` automatic cancellation cleanup when an external staging app fails before triggering an SMS.

### Directory Skeleton
```text
smsany-e2e-examples/
├── playwright-typescript/
│   ├── fixtures/
│   │   └── smsanyOtpFixture.ts    # Playwright test.extend fixture acquiring & cleaning up numbers
│   ├── tests/
│   │   └── signup-otp.spec.ts     # End-to-end onboarding verification test
│   ├── playwright.config.ts
│   └── package.json
├── cypress-typescript/
│   ├── cypress/
│   │   ├── tasks/
│   │   │   └── smsanyTasks.ts     # Node-side cy.task() handlers (keeps API key out of browser!)
│   │   └── e2e/
│   │       └── otp-login.cy.ts
│   └── package.json
├── python-pytest/
│   └── test_otp_flow.py
├── .github/
│   └── workflows/
│       └── e2e-smoke.yml          # Scheduled CI workflow using GitHub Actions Secrets
├── .env.example
├── LICENSE
└── README.md
```

---

## 5. `smsany666/smsany-compat-adapter` (Client-Side Migration & Compatibility Layer)

### Design Scope
- Helps developers whose existing scripts were written against legacy query-string conventions (such as `action=getBalance` / `action=getNumber` / `action=getStatus`) migrate cleanly to SMSAny's native `/api/v1/*` JSON REST API **purely on the client side** (or as a local loopback sidecar proxy inside the customer's own VPC).
- **Important Contract Boundary:** SMSAny's production server (`https://api.smsany.com`) exposes its native `/api/v1/*` JSON protocol (`openapi.json`), **not** legacy `handler_api.php` endpoints. Any service-code or country-ID mapping table between third-party legacy numeric country IDs and SMSAny ISO-2 codes (`US`, `GB`, etc.) must be maintained as an explicit, versioned client-side mapping file, with unverified legacy service aliases marked `// Pending confirmation against live GET /api/v1/catalog/services`.

### Directory Skeleton
```text
smsany-compat-adapter/
├── mappings/
│   ├── iso2-countries.json        # Deterministic ISO-3166 alpha-2 country mapping
│   └── service-aliases.example.json # Explicit user-reviewed alias map (unconfirmed codes flagged)
├── src/
│   ├── index.ts                   # Programmatic adapter library
│   ├── translator.ts              # Translates legacy getBalance/getNumber/getStatus/setStatus calls
│   │                              # into verified SMSAny /api/v1/* requests with Idempotency-Key
│   ├── stateStore.ts              # Maps orderNumber <-> persisted idempotency keys
│   └── localProxy.ts              # Optional 127.0.0.1-only loopback adapter for closed-source tools
├── docs/
│   └── MIGRATION_GUIDE.md         # Side-by-side mapping table -> native SMSAny /api/v1/* endpoints
├── tests/
│   └── translator.test.ts
├── .env.example
├── LICENSE
├── package.json
├── README.md
└── SECURITY.md
```
