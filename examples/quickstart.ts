/**
 * SMSAny Customer REST API — Production-Ready TypeScript Quickstart (Node.js >= 20)
 *
 * Verified against: https://www.smsany.com/api/openapi.json
 * Note: Outbound webhook push callbacks are NOT currently confirmed on production;
 *       use bounded polling against GET /api/v1/messages and GET /api/v1/orders.
 */

import { randomUUID } from "node:crypto";
import process from "node:process";
import { setTimeout as delay } from "node:timers/promises";

// ======================== 1. Named Protocol Constants ========================

const API_PATHS = Object.freeze({
  BALANCE: "/api/v1/balance",
  SERVICES: "/api/v1/catalog/services",
  PURCHASES: "/api/v1/purchases",
  ORDERS: "/api/v1/orders",
  MESSAGES: "/api/v1/messages",
  CANCEL_ORDER: "/api/v1/order-management/cancel",
  COMPLETE_ORDER: "/api/v1/order-management/complete",
});

const HEADER_NAMES = Object.freeze({
  ACCEPT: "Accept",
  API_KEY: "X-API-Key",
  IDEMPOTENCY_KEY: "Idempotency-Key",
});

const DEFAULTS = Object.freeze({
  POLL_INTERVAL_MS: 4_000,
  MAX_POLL_ATTEMPTS: 35,
  REQUEST_TIMEOUT_MS: 15_000,
  MIN_POLL_INTERVAL_MS: 2_000,
  MAX_POLL_ATTEMPTS_LIMIT: 300,
  PURCHASE_COUNT: 1,
  CANCEL_ELIGIBILITY_MS: 120_000, // Verified contract: cancellation opens 2 minutes after assignment
});

const DECIMAL_PRICE_PATTERN = /^(?!0+(?:\.0+)?$)(?:0|[1-9][0-9]{0,11})(?:\.[0-9]{1,4})?$/;
const COUNTRY_CODE_PATTERN = /^(?:[Aa][Nn][Yy]|[A-Za-z]{2})$/;

// ======================== 2. Verified OpenAPI Types ========================

export type PurchaseItemStatus = "SUCCESS" | "FAILED" | "RESULT_UNKNOWN";

export type OrderLifecycleStatus =
  | "PURCHASING"
  | "ACTIVE"
  | "CANCEL_PENDING"
  | "RESULT_UNKNOWN"
  | "COMPLETED"
  | "CANCELLED"
  | "NUMBER_UNAVAILABLE"
  | "EXPIRED"
  | "FAILED";

export type OrderPaymentState = "HELD" | "CAPTURED" | "RELEASED" | "NONE";

export interface ApiErrorDetail {
  readonly code: string;
  readonly message: string;
}

export interface CustomerBalance {
  readonly available: string;
  readonly held: string;
  readonly currency: string;
  readonly updatedAt: string;
}

export interface CustomerBalanceResponse {
  readonly data: CustomerBalance;
}

export interface CustomerPurchasedNumber {
  readonly orderNumber: string;
  readonly serviceName: string;
  readonly countryName: string;
  readonly phoneNumber: string | null;
  readonly status: PurchaseItemStatus;
  readonly error?: ApiErrorDetail;
}

export interface CustomerPurchaseResponse {
  readonly data?: {
    readonly items: readonly CustomerPurchasedNumber[];
    readonly count: number;
  };
  readonly error?: ApiErrorDetail;
  readonly requestId?: string;
}

export interface CustomerOrder {
  readonly orderNumber: string;
  readonly price: string;
  readonly currency: string;
  readonly status: OrderLifecycleStatus;
  readonly paymentState: OrderPaymentState;
  readonly receivedMessageCount: number;
  readonly phoneNumber: string | null;
  readonly expiresAt: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly serviceCode: string;
  readonly serviceName: string;
  readonly countryCode: string;
  readonly countryName: string;
}

export interface CustomerOrderPageResponse {
  readonly data: {
    readonly items: readonly CustomerOrder[];
    readonly nextCursor?: string | null;
  };
}

export interface CustomerOrderManagementResponse {
  readonly data: CustomerOrder;
}

export interface CustomerMessage {
  readonly messageId: string;
  readonly body: string;
  readonly verificationCode: string | null;
  readonly receivedAt: string;
  readonly orderNumber: string;
  readonly phoneNumber: string;
}

export interface CustomerMessagePageResponse {
  readonly data: {
    readonly items: readonly CustomerMessage[];
    readonly nextCursor?: string | null;
  };
}

// ======================== 3. Structured Redacting Logger ========================

type LogLevel = "INFO" | "WARN" | "ERROR";

class StructuredLogger {
  public info(event: string, context: Readonly<Record<string, unknown>> = {}): void {
    this.emit("INFO", event, context);
  }

  public warn(event: string, context: Readonly<Record<string, unknown>> = {}): void {
    this.emit("WARN", event, context);
  }

  public error(event: string, context: Readonly<Record<string, unknown>> = {}): void {
    this.emit("ERROR", event, context);
  }

  private emit(level: LogLevel, event: string, context: Readonly<Record<string, unknown>>): void {
    const record = JSON.stringify({
      timestamp: new Date().toISOString(),
      level,
      event,
      ...context,
    });
    const stream = level === "ERROR" ? process.stderr : process.stdout;
    stream.write(`${record}\n`);
  }
}

const logger = new StructuredLogger();

function maskPhone(phone: string | null): string {
  if (!phone) return "unassigned";
  if (phone.length <= 6) return "***";
  return `${phone.slice(0, 4)}***${phone.slice(-3)}`;
}

function maskOtp(code: string | null, reveal: boolean): string {
  if (!code) return "none";
  return reveal ? code : `${"*".repeat(Math.max(code.length - 2, 2))}${code.slice(-2)}`;
}

// ======================== 4. Validated Runtime Configuration ========================

export interface QuickstartConfig {
  readonly apiOrigin: string;
  readonly apiKey: string;
  readonly serviceCode: string;
  readonly countryCode: string;
  readonly maxPriceUsd: string;
  readonly pollIntervalMs: number;
  readonly maxPollAttempts: number;
  readonly revealOtpInLogs: boolean;
}

function loadConfigFromEnv(env: NodeJS.ProcessEnv): QuickstartConfig {
  const rawOrigin = (env.SMSANY_API_ORIGIN ?? "").trim().replace(/\/+$/, "");
  const apiKey = (env.SMSANY_API_KEY ?? "").trim();
  const serviceCode = (env.SMSANY_SERVICE_CODE ?? "").trim();
  const countryCode = (env.SMSANY_COUNTRY_CODE ?? "any").trim();
  const maxPriceUsd = (env.SMSANY_MAX_PRICE_USD ?? "").trim();

  if (!rawOrigin) {
    throw new Error("Missing required environment variable: SMSANY_API_ORIGIN");
  }
  const parsedOrigin = new URL(rawOrigin);
  if (parsedOrigin.protocol !== "https:") {
    throw new Error("SMSANY_API_ORIGIN must use https://");
  }
  if (!apiKey || apiKey === "replace_with_your_scoped_api_key") {
    throw new Error("Missing valid SMSANY_API_KEY environment variable.");
  }
  if (!serviceCode || serviceCode.length > 128) {
    throw new Error("SMSANY_SERVICE_CODE must be a non-empty catalog service code (1..128 chars).");
  }
  if (!COUNTRY_CODE_PATTERN.test(countryCode)) {
    throw new Error("SMSANY_COUNTRY_CODE must be a two-letter ISO code (e.g. US) or 'any'.");
  }
  if (!DECIMAL_PRICE_PATTERN.test(maxPriceUsd)) {
    throw new Error("SMSANY_MAX_PRICE_USD must be a positive USD decimal string with up to 4 decimals.");
  }

  const pollIntervalMs = env.SMSANY_POLL_INTERVAL_MS
    ? Number.parseInt(env.SMSANY_POLL_INTERVAL_MS, 10)
    : DEFAULTS.POLL_INTERVAL_MS;
  const maxPollAttempts = env.SMSANY_MAX_POLL_ATTEMPTS
    ? Number.parseInt(env.SMSANY_MAX_POLL_ATTEMPTS, 10)
    : DEFAULTS.MAX_POLL_ATTEMPTS;

  if (!Number.isSafeInteger(pollIntervalMs) || pollIntervalMs < DEFAULTS.MIN_POLL_INTERVAL_MS) {
    throw new Error(`SMSANY_POLL_INTERVAL_MS must be an integer >= ${DEFAULTS.MIN_POLL_INTERVAL_MS}.`);
  }
  if (
    !Number.isSafeInteger(maxPollAttempts) ||
    maxPollAttempts < 1 ||
    maxPollAttempts > DEFAULTS.MAX_POLL_ATTEMPTS_LIMIT
  ) {
    throw new Error(`SMSANY_MAX_POLL_ATTEMPTS must be between 1 and ${DEFAULTS.MAX_POLL_ATTEMPTS_LIMIT}.`);
  }

  return Object.freeze({
    apiOrigin: parsedOrigin.origin,
    apiKey,
    serviceCode,
    countryCode,
    maxPriceUsd,
    pollIntervalMs,
    maxPollAttempts,
    revealOtpInLogs: env.SMSANY_REVEAL_OTP_IN_LOGS === "true",
  });
}

// ======================== 5. Minimal Typed HTTP Client ========================

class SmsAnyApiError extends Error {
  public readonly status: number;
  public readonly errorCode: string;
  public readonly requestId?: string;

  public constructor(status: number, errorCode: string, message: string, requestId?: string) {
    super(`HTTP ${status} [${errorCode}]: ${message}`);
    this.name = "SmsAnyApiError";
    this.status = status;
    this.errorCode = errorCode;
    this.requestId = requestId;
  }
}

class SmsAnyClient {
  private readonly config: QuickstartConfig;

  public constructor(config: QuickstartConfig) {
    this.config = config;
  }

  public async getBalance(): Promise<CustomerBalance> {
    const res = await this.request<CustomerBalanceResponse>("GET", API_PATHS.BALANCE);
    return res.body.data;
  }

  public async purchaseNumber(idempotencyKey: string): Promise<CustomerPurchasedNumber> {
    const params = new URLSearchParams({
      service: this.config.serviceCode,
      country: this.config.countryCode,
      maxPrice: this.config.maxPriceUsd,
      count: String(DEFAULTS.PURCHASE_COUNT),
    });
    const res = await this.request<CustomerPurchaseResponse>(
      "POST",
      `${API_PATHS.PURCHASES}?${params.toString()}`,
      idempotencyKey,
      true,
    );

    const items = res.body.data?.items ?? [];
    if (!res.ok && (res.status !== 409 || items.length === 0)) {
      throw new SmsAnyApiError(
        res.status,
        res.body.error?.code ?? "PURCHASE_FAILED",
        res.body.error?.message ?? "Purchase request failed.",
        res.body.requestId,
      );
    }
    const first = items[0];
    if (!first) {
      throw new SmsAnyApiError(res.status, "EMPTY_PURCHASE_ITEMS", "No purchase item returned.");
    }
    return first;
  }

  public async getOrder(orderNumber: string): Promise<CustomerOrder | undefined> {
    const params = new URLSearchParams({ orderNumbers: orderNumber });
    const res = await this.request<CustomerOrderPageResponse>(
      "GET",
      `${API_PATHS.ORDERS}?${params.toString()}`,
    );
    return res.body.data.items[0];
  }

  public async listMessages(orderNumber: string): Promise<readonly CustomerMessage[]> {
    const collected: CustomerMessage[] = [];
    let cursor: string | undefined;

    do {
      const params = new URLSearchParams({ orderNumbers: orderNumber });
      if (cursor) params.set("cursor", cursor);
      const res = await this.request<CustomerMessagePageResponse>(
        "GET",
        `${API_PATHS.MESSAGES}?${params.toString()}`,
      );
      collected.push(...res.body.data.items);
      cursor = res.body.data.nextCursor ?? undefined;
    } while (cursor);

    return collected;
  }

  public async cancelOrder(orderNumber: string, idempotencyKey: string): Promise<CustomerOrder> {
    const params = new URLSearchParams({ orderNumber });
    const res = await this.request<CustomerOrderManagementResponse>(
      "POST",
      `${API_PATHS.CANCEL_ORDER}?${params.toString()}`,
      idempotencyKey,
    );
    return res.body.data;
  }

  private async request<T>(
    method: "GET" | "POST",
    pathWithQuery: string,
    idempotencyKey?: string,
    allowConflictWithBody = false,
  ): Promise<{ readonly ok: boolean; readonly status: number; readonly body: T }> {
    const headers: Record<string, string> = {
      [HEADER_NAMES.ACCEPT]: "application/json",
      [HEADER_NAMES.API_KEY]: this.config.apiKey,
    };
    if (idempotencyKey) {
      headers[HEADER_NAMES.IDEMPOTENCY_KEY] = idempotencyKey;
    }

    const response = await fetch(`${this.config.apiOrigin}${pathWithQuery}`, {
      method,
      headers,
      signal: AbortSignal.timeout(DEFAULTS.REQUEST_TIMEOUT_MS),
    });

    const payload = (await response.json()) as T & {
      readonly error?: ApiErrorDetail;
      readonly requestId?: string;
    };

    if (!response.ok && !(allowConflictWithBody && response.status === 409)) {
      throw new SmsAnyApiError(
        response.status,
        payload.error?.code ?? "API_REQUEST_FAILED",
        payload.error?.message ?? `Request failed with status ${response.status}`,
        payload.requestId,
      );
    }

    return { ok: response.ok, status: response.status, body: payload };
  }
}

// ======================== 6. End-to-End Execution Flow ========================

async function runQuickstart(): Promise<void> {
  const config = loadConfigFromEnv(process.env);
  const client = new SmsAnyClient(config);

  const balance = await client.getBalance();
  logger.info("wallet_balance_checked", {
    available: balance.available,
    held: balance.held,
    currency: balance.currency,
  });

  const purchaseIdempotencyKey = `purchase-${randomUUID()}`;
  const purchased = await client.purchaseNumber(purchaseIdempotencyKey);
  const assignedAtMs = Date.now();

  logger.info("purchase_outcome_received", {
    orderNumber: purchased.orderNumber,
    status: purchased.status,
    serviceName: purchased.serviceName,
    countryName: purchased.countryName,
    maskedPhone: maskPhone(purchased.phoneNumber),
  });

  if (purchased.status === "FAILED") {
    throw new Error(
      `Number acquisition failed [${purchased.error?.code ?? "UNKNOWN"}]: ${purchased.error?.message ?? ""}`,
    );
  }

  if (purchased.status === "RESULT_UNKNOWN") {
    const order = await client.getOrder(purchased.orderNumber);
    logger.warn("purchase_result_unknown_inspected", {
      orderNumber: purchased.orderNumber,
      resolvedStatus: order?.status ?? "NOT_FOUND",
      paymentState: order?.paymentState ?? "NONE",
    });
    if (!order || (order.status !== "ACTIVE" && order.status !== "PURCHASING")) {
      return;
    }
  }

  const seenMessageIds = new Set<string>();
  for (let attempt = 1; attempt <= config.maxPollAttempts; attempt += 1) {
    const messages = await client.listMessages(purchased.orderNumber);
    for (const msg of messages) {
      if (seenMessageIds.has(msg.messageId)) continue;
      seenMessageIds.add(msg.messageId);
      logger.info("sms_verification_received", {
        orderNumber: msg.orderNumber,
        messageId: msg.messageId,
        receivedAt: msg.receivedAt,
        verificationCode: maskOtp(msg.verificationCode, config.revealOtpInLogs),
      });
      return;
    }
    await delay(config.pollIntervalMs);
  }

  // No SMS arrived within the polling budget; cancel if past the 2-minute post-assignment window.
  const elapsedMs = Date.now() - assignedAtMs;
  if (elapsedMs >= DEFAULTS.CANCEL_ELIGIBILITY_MS) {
    const cancelled = await client.cancelOrder(purchased.orderNumber, `cancel-${randomUUID()}`);
    logger.warn("order_cancelled_without_sms", {
      orderNumber: cancelled.orderNumber,
      status: cancelled.status,
      paymentState: cancelled.paymentState,
    });
  } else {
    logger.warn("polling_window_ended_before_cancel_window", {
      orderNumber: purchased.orderNumber,
      remainingMsUntilCancelable: DEFAULTS.CANCEL_ELIGIBILITY_MS - elapsedMs,
    });
  }
}

runQuickstart().catch((err: unknown) => {
  logger.error("quickstart_failed", {
    errorName: err instanceof Error ? err.name : "UnknownError",
    message: err instanceof Error ? err.message : String(err),
    ...(err instanceof SmsAnyApiError && err.requestId ? { requestId: err.requestId } : {}),
  });
  process.exitCode = 1;
});
