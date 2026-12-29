# Security Policy / 安全与漏洞披露策略

## Supported Scope

This policy covers:
- Public code examples, SDKs, and documentation published under [`github.com/smsany666`](https://github.com/smsany666)
- The production SMSAny web platform (`https://www.smsany.com/`) and Customer REST API (`https://api.smsany.com`)

| Target | Status | Security Updates |
| :--- | :--- | :--- |
| `https://www.smsany.com` & `https://api.smsany.com` (`/api/v1/*`) | Production | Active |
| `smsany666/smsany666` (`main` branch) | Active | Active |

---

## Reporting a Vulnerability (负责任披露渠道)

**Please do NOT open public GitHub Issues, Pull Requests, or Discussions for security vulnerabilities, credential leaks, or account-specific order/billing disputes.**

Send security reports privately by email to:

- **Email:** [support@smsany.com](mailto:support@smsany.com?subject=SECURITY%20REPORT%3A%20SMSAny)
- **Recommended Subject Prefix:** `[SECURITY] Brief summary of the finding`

### What to Include
1. Affected domain, endpoint path, or repository file path.
2. Minimal, reproducible steps (including request method, non-sensitive headers, and correlation `requestId` if returned).
3. Potential impact assessment.

### What NEVER to Send or Publish
- Live `X-API-Key` values, browser session cookies, or account passwords.
- Unredacted inbound SMS bodies, active OTP verification codes, or full payment instrument details.

### Response & Handling Commitment
- We review incoming security reports promptly, confirm receipt, and remediate verified vulnerabilities before any public disclosure.
- If an `X-API-Key` is accidentally committed or exposed anywhere, **revoke it immediately** in [Manage API Keys](https://www.smsany.com/api-keys/) (`https://www.smsany.com/zh/api-keys/`).

---

## API Key & Integration Security Baseline

When integrating with the SMSAny Customer API:
1. **Environment Configuration Only:** Load `SMSANY_API_KEY` and `SMSANY_API_ORIGIN` from environment variables or a secret manager. Never hardcode credentials in source files.
2. **Server-Side Execution Only:** Customer API keys authenticate server-to-server calls (`X-API-Key`) and must never be shipped in browser JavaScript, mobile apps, or client-side desktop bundles.
3. **Least-Privilege Scopes:** Provision separate keys with minimal scopes (`catalog:read`, `orders:read`, `orders:write`, `orders:manage`, `wallet:read`) and configure optional expiration dates for CI/CD runners.
4. **Log Redaction:** Treat `X-API-Key`, `phoneNumber`, `body`, and `verificationCode` as sensitive data—mask or omit them from application logs and CI artifacts.
