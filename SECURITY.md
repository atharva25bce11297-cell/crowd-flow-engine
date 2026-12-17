# Security Policy

## Reporting a Vulnerability

CrowdFlow Engine takes security vulnerabilities seriously—especially issues affecting authentication, tenant/IDOR isolation, billing webhook verification, encrypted blueprint storage, or client-side ONNX/WASM execution.

If you discover a security vulnerability, please **do not** open a public GitHub issue or publish exploit details before coordinated triage.

- **Security Contact**: `security@crowdflow-engine.com` (or `support@crowdflow-engine.com` — centralized in `src/constants/legalConfig.ts`)
- **Please Include**:
  - Affected route, endpoint, or module
  - Clear reproduction steps or minimal proof of concept
  - Assessed impact and suggested remediation, if known

## Response Commitments

- Initial acknowledgment within **48 hours** of report receipt.
- Status update and remediation plan within **7 business days** for confirmed vulnerabilities.
- Coordinated disclosure once a fix or mitigation has shipped.

## In-Scope Security Controls

- JWT / HTTP-only cookie authentication and Cloudflare Turnstile verification
- Server-side payment gateway signature verification (Dodo Payments & Razorpay) and coupon redemption concurrency controls
- Blueprint upload magic-byte validation, dimension guards, and Fernet at-rest encryption
- HTTP security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`)
