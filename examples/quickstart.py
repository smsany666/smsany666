"""SMSAny Customer REST API — Production-Ready Python 3.11+ Quickstart.

Verified against: https://www.smsany.com/api/openapi.json
Zero third-party runtime dependencies (uses standard library urllib, dataclasses, logging).
Note: Outbound webhook push callbacks are NOT currently confirmed on production;
      poll GET /api/v1/messages and GET /api/v1/orders instead.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation
import json
import logging
import os
import re
import sys
import time
from typing import Any, Final
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urlparse
from urllib.request import Request, urlopen
import uuid

# ======================== 1. Named Protocol Constants ========================

PATH_BALANCE: Final[str] = "/api/v1/balance"
PATH_PURCHASES: Final[str] = "/api/v1/purchases"
PATH_ORDERS: Final[str] = "/api/v1/orders"
PATH_MESSAGES: Final[str] = "/api/v1/messages"
PATH_CANCEL_ORDER: Final[str] = "/api/v1/order-management/cancel"

HEADER_ACCEPT: Final[str] = "Accept"
HEADER_API_KEY: Final[str] = "X-API-Key"
HEADER_IDEMPOTENCY_KEY: Final[str] = "Idempotency-Key"

DEFAULT_POLL_INTERVAL_MS: Final[int] = 4_000
DEFAULT_MAX_POLL_ATTEMPTS: Final[int] = 35
MIN_POLL_INTERVAL_MS: Final[int] = 2_000
MAX_POLL_ATTEMPTS_LIMIT: Final[int] = 300
REQUEST_TIMEOUT_SECONDS: Final[float] = 15.0
DEFAULT_PURCHASE_COUNT: Final[int] = 1
CANCEL_ELIGIBILITY_SECONDS: Final[float] = 120.0

COUNTRY_CODE_RE: Final[re.Pattern[str]] = re.compile(r"^(?:[Aa][Nn][Yy]|[A-Za-z]{2})$")
DECIMAL_PRICE_RE: Final[re.Pattern[str]] = re.compile(
    r"^(?!0+(?:\.0+)?$)(?:0|[1-9][0-9]{0,11})(?:\.[0-9]{1,4})?$"
)


# ======================== 2. Structured JSON Logger ========================


class JsonLineFormatter(logging.Formatter):
    """Formats log records as single-line structured JSON objects."""

    def format(self, record: logging.LogRecord) -> str:
        payload: dict[str, Any] = {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "level": record.levelname,
            "event": record.getMessage(),
        }
        extra_context = getattr(record, "context", None)
        if isinstance(extra_context, dict):
            payload.update(extra_context)
        return json.dumps(payload, ensure_ascii=False)


def configure_logger() -> logging.Logger:
    log = logging.getLogger("smsany.quickstart")
    if not log.handlers:
        handler = logging.StreamHandler(stream=sys.stdout)
        handler.setFormatter(JsonLineFormatter())
        log.addHandler(handler)
        log.setLevel(logging.INFO)
        log.propagate = False
    return log


logger = configure_logger()


def mask_phone(phone: str | None) -> str:
    if not phone:
        return "unassigned"
    if len(phone) <= 6:
        return "***"
    return f"{phone[:4]}***{phone[-3:]}"


def mask_otp(code: str | None, reveal: bool) -> str:
    if not code:
        return "none"
    if reveal:
        return code
    hidden_len = max(len(code) - 2, 2)
    return f"{'*' * hidden_len}{code[-2:]}"


# ======================== 3. Typed Models & Config ========================


@dataclass(frozen=True)
class QuickstartConfig:
    api_origin: str
    api_key: str
    service_code: str
    country_code: str
    max_price_usd: str
    poll_interval_seconds: float
    max_poll_attempts: int
    reveal_otp_in_logs: bool


@dataclass(frozen=True)
class WalletBalance:
    available: Decimal
    held: Decimal
    currency: str
    updated_at: str


@dataclass(frozen=True)
class PurchasedNumber:
    order_number: str
    service_name: str
    country_name: str
    phone_number: str | None
    status: str
    error_code: str | None = None
    error_message: str | None = None


@dataclass(frozen=True)
class InboundMessage:
    message_id: str
    order_number: str
    phone_number: str
    body: str
    verification_code: str | None
    received_at: str


class SmsAnyApiError(RuntimeError):
    """Raised when the SMSAny Customer API returns an error response."""

    def __init__(
        self,
        status: int,
        error_code: str,
        message: str,
        request_id: str | None = None,
    ) -> None:
        super().__init__(f"HTTP {status} [{error_code}]: {message}")
        self.status = status
        self.error_code = error_code
        self.request_id = request_id


def load_config_from_env() -> QuickstartConfig:
    raw_origin = os.environ.get("SMSANY_API_ORIGIN", "").strip().rstrip("/")
    api_key = os.environ.get("SMSANY_API_KEY", "").strip()
    service_code = os.environ.get("SMSANY_SERVICE_CODE", "").strip()
    country_code = os.environ.get("SMSANY_COUNTRY_CODE", "any").strip()
    max_price_usd = os.environ.get("SMSANY_MAX_PRICE_USD", "").strip()

    if not raw_origin:
        raise ValueError("Missing required environment variable: SMSANY_API_ORIGIN")
    parsed = urlparse(raw_origin)
    if parsed.scheme != "https" or not parsed.netloc:
        raise ValueError("SMSANY_API_ORIGIN must be a valid https:// origin.")
    if not api_key or api_key == "replace_with_your_scoped_api_key":
        raise ValueError("Missing valid SMSANY_API_KEY environment variable.")
    if not service_code or len(service_code) > 128:
        raise ValueError("SMSANY_SERVICE_CODE must be 1..128 characters.")
    if not COUNTRY_CODE_RE.match(country_code):
        raise ValueError("SMSANY_COUNTRY_CODE must be a 2-letter ISO code or 'any'.")
    if not DECIMAL_PRICE_RE.match(max_price_usd):
        raise ValueError("SMSANY_MAX_PRICE_USD must be a positive USD decimal string (<=4 decimals).")
    try:
        if Decimal(max_price_usd) <= Decimal("0"):
            raise ValueError("SMSANY_MAX_PRICE_USD must be greater than 0.")
    except InvalidOperation as exc:
        raise ValueError("SMSANY_MAX_PRICE_USD is not a valid decimal.") from exc

    poll_ms = int(os.environ.get("SMSANY_POLL_INTERVAL_MS", str(DEFAULT_POLL_INTERVAL_MS)))
    max_attempts = int(os.environ.get("SMSANY_MAX_POLL_ATTEMPTS", str(DEFAULT_MAX_POLL_ATTEMPTS)))
    if poll_ms < MIN_POLL_INTERVAL_MS:
        raise ValueError(f"SMSANY_POLL_INTERVAL_MS must be >= {MIN_POLL_INTERVAL_MS}.")
    if not (1 <= max_attempts <= MAX_POLL_ATTEMPTS_LIMIT):
        raise ValueError(f"SMSANY_MAX_POLL_ATTEMPTS must be between 1 and {MAX_POLL_ATTEMPTS_LIMIT}.")

    return QuickstartConfig(
        api_origin=f"{parsed.scheme}://{parsed.netloc}",
        api_key=api_key,
        service_code=service_code,
        country_code=country_code,
        max_price_usd=max_price_usd,
        poll_interval_seconds=poll_ms / 1000.0,
        max_poll_attempts=max_attempts,
        reveal_otp_in_logs=os.environ.get("SMSANY_REVEAL_OTP_IN_LOGS", "false").lower() == "true",
    )


# ======================== 4. Minimal Verified Client ========================


class SmsAnyClient:
    def __init__(self, config: QuickstartConfig) -> None:
        self._config = config

    def get_balance(self) -> WalletBalance:
        _, payload = self._request("GET", PATH_BALANCE)
        data = payload["data"]
        return WalletBalance(
            available=Decimal(str(data["available"])),
            held=Decimal(str(data["held"])),
            currency=str(data["currency"]),
            updated_at=str(data["updatedAt"]),
        )

    def purchase_number(self, idempotency_key: str) -> PurchasedNumber:
        query = urlencode(
            {
                "service": self._config.service_code,
                "country": self._config.country_code,
                "maxPrice": self._config.max_price_usd,
                "count": str(DEFAULT_PURCHASE_COUNT),
            }
        )
        status, payload = self._request(
            "POST",
            f"{PATH_PURCHASES}?{query}",
            idempotency_key=idempotency_key,
            allow_conflict_items=True,
        )
        items = payload.get("data", {}).get("items", [])
        if not items:
            err = payload.get("error", {})
            raise SmsAnyApiError(
                status=status,
                error_code=str(err.get("code", "EMPTY_PURCHASE_ITEMS")),
                message=str(err.get("message", "No purchase items returned.")),
                request_id=payload.get("requestId"),
            )
        first = items[0]
        item_err = first.get("error") or {}
        return PurchasedNumber(
            order_number=str(first["orderNumber"]),
            service_name=str(first["serviceName"]),
            country_name=str(first["countryName"]),
            phone_number=first.get("phoneNumber"),
            status=str(first["status"]),
            error_code=item_err.get("code"),
            error_message=item_err.get("message"),
        )

    def get_order(self, order_number: str) -> dict[str, Any] | None:
        query = urlencode({"orderNumbers": order_number})
        _, payload = self._request("GET", f"{PATH_ORDERS}?{query}")
        items: list[dict[str, Any]] = payload.get("data", {}).get("items", [])
        return items[0] if items else None

    def list_messages(self, order_number: str) -> list[InboundMessage]:
        collected: list[InboundMessage] = []
        cursor: str | None = None
        while True:
            params: dict[str, str] = {"orderNumbers": order_number}
            if cursor:
                params["cursor"] = cursor
            _, payload = self._request("GET", f"{PATH_MESSAGES}?{urlencode(params)}")
            data = payload.get("data", {})
            for raw in data.get("items", []):
                collected.append(
                    InboundMessage(
                        message_id=str(raw["messageId"]),
                        order_number=str(raw["orderNumber"]),
                        phone_number=str(raw["phoneNumber"]),
                        body=str(raw["body"]),
                        verification_code=raw.get("verificationCode"),
                        received_at=str(raw["receivedAt"]),
                    )
                )
            next_cursor = data.get("nextCursor")
            if not next_cursor:
                break
            cursor = str(next_cursor)
        return collected

    def cancel_order(self, order_number: str, idempotency_key: str) -> dict[str, Any]:
        query = urlencode({"orderNumber": order_number})
        _, payload = self._request(
            "POST",
            f"{PATH_CANCEL_ORDER}?{query}",
            idempotency_key=idempotency_key,
        )
        return dict(payload["data"])

    def _request(
        self,
        method: str,
        path_with_query: str,
        idempotency_key: str | None = None,
        allow_conflict_items: bool = False,
    ) -> tuple[int, dict[str, Any]]:
        headers: dict[str, str] = {
            HEADER_ACCEPT: "application/json",
            HEADER_API_KEY: self._config.api_key,
        }
        if idempotency_key:
            headers[HEADER_IDEMPOTENCY_KEY] = idempotency_key

        req = Request(
            url=f"{self._config.api_origin}{path_with_query}",
            method=method,
            headers=headers,
        )
        try:
            with urlopen(req, timeout=REQUEST_TIMEOUT_SECONDS) as resp:
                return resp.status, json.loads(resp.read().decode("utf-8"))
        except HTTPError as http_err:
            raw_body = http_err.read().decode("utf-8", errors="replace")
            try:
                parsed: dict[str, Any] = json.loads(raw_body)
            except json.JSONDecodeError:
                parsed = {}
            if allow_conflict_items and http_err.code == 409 and parsed.get("data", {}).get("items"):
                return http_err.code, parsed
            err_obj = parsed.get("error") or {}
            raise SmsAnyApiError(
                status=http_err.code,
                error_code=str(err_obj.get("code", "API_HTTP_ERROR")),
                message=str(err_obj.get("message", f"HTTP {http_err.code}")),
                request_id=parsed.get("requestId"),
            ) from http_err
        except URLError as url_err:
            raise RuntimeError(f"Network error contacting SMSAny API: {url_err.reason}") from url_err


# ======================== 5. Main Workflow ========================


def run_quickstart() -> int:
    config = load_config_from_env()
    client = SmsAnyClient(config)

    balance = client.get_balance()
    logger.info(
        "wallet_balance_checked",
        extra={
            "context": {
                "available": str(balance.available),
                "held": str(balance.held),
                "currency": balance.currency,
            }
        },
    )

    purchased = client.purchase_number(idempotency_key=f"purchase-{uuid.uuid4()}")
    assigned_monotonic = time.monotonic()

    logger.info(
        "purchase_outcome_received",
        extra={
            "context": {
                "orderNumber": purchased.order_number,
                "status": purchased.status,
                "serviceName": purchased.service_name,
                "countryName": purchased.country_name,
                "maskedPhone": mask_phone(purchased.phone_number),
            }
        },
    )

    if purchased.status == "FAILED":
        raise RuntimeError(
            f"Number acquisition failed [{purchased.error_code or 'UNKNOWN'}]: {purchased.error_message or ''}"
        )

    if purchased.status == "RESULT_UNKNOWN":
        order = client.get_order(purchased.order_number)
        resolved_status = str(order["status"]) if order else "NOT_FOUND"
        logger.warning(
            "purchase_result_unknown_inspected",
            extra={"context": {"orderNumber": purchased.order_number, "resolvedStatus": resolved_status}},
        )
        if resolved_status not in {"ACTIVE", "PURCHASING"}:
            return 0

    seen_ids: set[str] = set()
    for _ in range(config.max_poll_attempts):
        for msg in client.list_messages(purchased.order_number):
            if msg.message_id in seen_ids:
                continue
            seen_ids.add(msg.message_id)
            logger.info(
                "sms_verification_received",
                extra={
                    "context": {
                        "orderNumber": msg.order_number,
                        "messageId": msg.message_id,
                        "receivedAt": msg.received_at,
                        "verificationCode": mask_otp(msg.verification_code, config.reveal_otp_in_logs),
                    }
                },
            )
            return 0
        time.sleep(config.poll_interval_seconds)

    elapsed = time.monotonic() - assigned_monotonic
    if elapsed >= CANCEL_ELIGIBILITY_SECONDS:
        cancelled = client.cancel_order(purchased.order_number, idempotency_key=f"cancel-{uuid.uuid4()}")
        logger.warning(
            "order_cancelled_without_sms",
            extra={
                "context": {
                    "orderNumber": cancelled.get("orderNumber"),
                    "status": cancelled.get("status"),
                    "paymentState": cancelled.get("paymentState"),
                }
            },
        )
    else:
        logger.warning(
            "polling_window_ended_before_cancel_window",
            extra={
                "context": {
                    "orderNumber": purchased.order_number,
                    "remainingSecondsUntilCancelable": round(CANCEL_ELIGIBILITY_SECONDS - elapsed, 1),
                }
            },
        )
    return 0


if __name__ == "__main__":
    try:
        sys.exit(run_quickstart())
    except Exception as exc:  # noqa: BLE001
        context: dict[str, Any] = {"errorType": type(exc).__name__, "message": str(exc)}
        if isinstance(exc, SmsAnyApiError) and exc.request_id:
            context["requestId"] = exc.request_id
        logger.error("quickstart_failed", extra={"context": context})
        sys.exit(1)
