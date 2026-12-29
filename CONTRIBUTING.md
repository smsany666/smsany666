# Contributing to SMSAny Public Repositories

Thank you for your interest in improving SMSAny's documentation, examples, and developer tooling!

## Scope of Contributions

We welcome Pull Requests and Issues for:
- Documentation improvements, translation fixes (`en`, `zh-CN`, `ru`), and typo corrections.
- Runnable, strictly typed integration examples (TypeScript, Python, Go, Playwright, Cypress, CI workflows) built against the verified [SMSAny OpenAPI specification](https://www.smsany.com/api/openapi.json).
- Bug reports in public scripts or SDK wrappers.

For account, order, billing, or wallet support, please contact [support@smsany.com](mailto:support@smsany.com) directly rather than opening a public GitHub Issue. For security vulnerabilities, follow [`SECURITY.md`](./SECURITY.md).

---

## Engineering & Code Quality Standards

All code and documentation in `@smsany666` repositories must adhere to the following production rules:

1. **Zero Hardcoding & Configuration Isolation**
   - Never hardcode API keys, base URLs, service/country codes, prices, or magic numbers inside business logic.
   - Read runtime configuration from environment variables (documented in `.env.example`) with explicit validation and named constants.
2. **Verified Contracts Only (No Unconfirmed Endpoints or Rates)**
   - Every endpoint path, query parameter, header (`X-API-Key`, `Idempotency-Key`), and response schema must match [`https://www.smsany.com/api/openapi.json`](https://www.smsany.com/api/openapi.json).
   - Never invent static dollar prices/rates (live prices change dynamically; use `maxPrice` caps).
   - If referencing an unconfirmed or future capability (such as webhook push delivery), explicitly mark it in comments/docs as `Pending confirmation / Not currently available on production`.
3. **Explicit Static Typing & Defensive Error Handling**
   - TypeScript code must pass `tsc --noEmit --strict` without `any`.
   - Python code must target Python `3.11+` with complete type annotations (`mypy --strict` compatible) and handle decimal currency strings safely without floating-point rounding errors.
   - Handle `RESULT_UNKNOWN` and HTTP `409` purchase responses safely by querying `GET /api/v1/orders` rather than blindly re-purchasing.
4. **Structured Logging & Redaction**
   - Use a structured logger (`logging` in Python, structured logger utility in TypeScript) instead of raw `print()` or `console.log()`.
   - Never log `X-API-Key` credentials or unredacted OTP secrets in default log output.

---

## Pull Request Checklist

- [ ] No secrets, live `orderNumber`s, real phone numbers, or SMS bodies are included in commits.
- [ ] All API paths and field names are verified against `https://www.smsany.com/api/openapi.json`.
- [ ] Code examples include explicit type annotations, structured logging, and environment-variable configuration.
- [ ] Both English (`README.md`) and Simplified Chinese (`README.zh-CN.md`) docs remain consistent when user-facing behavior changes.
