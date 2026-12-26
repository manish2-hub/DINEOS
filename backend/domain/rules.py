"""Framework-free business rules. Django services must call these inside a
transaction with row locks; these functions alone do not give concurrency safety."""
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from decimal import Decimal, ROUND_HALF_UP

class RuleError(Exception):
    pass

def money(x):
    return Decimal(x).quantize(Decimal("0.01"), ROUND_HALF_UP)

def access(now: datetime, ends_at: datetime, grace_days=7):
    if now < ends_at:
        return "FULL"
    return "GRACE" if now < ends_at + timedelta(days=grace_days) else "RESTRICTED"

@dataclass
class Stock:
    on_hand: Decimal
    reserved: Decimal = Decimal(0)
    ledger: list = field(default_factory=list)  # (kind, qty, order_id)

    def move(self, kind, qty, order_id):
        if qty <= 0:
            raise RuleError("quantity must be positive")
        if kind == "RESERVE":
            if qty > self.on_hand - self.reserved:
                raise RuleError("insufficient stock")
            self.reserved += qty
        else:  # DEDUCT or RELEASE
            self.reserved -= qty
            if kind == "DEDUCT":
                self.on_hand -= qty
        self.ledger.append((kind, qty, order_id))

@dataclass
class Session:
    verified: bool = False
    closed: bool = False

@dataclass
class Order:
    id: int
    session: Session
    lines: list  # (Stock, qty)
    created_at: datetime
    status: str = "PENDING_APPROVAL"
    waiter_id: int | None = None
    escalated: bool = False

def _require(order, *states):
    if order.status not in states:
        raise RuleError(f"not allowed from {order.status}")

def _approve(order):
    need = {}
    for stock, qty in order.lines:
        need[id(stock)] = (stock, need.get(id(stock), (stock, 0))[1] + qty)
    # check everything first, so a failure reserves nothing
    if any(q > s.on_hand - s.reserved for s, q in need.values()):
        raise RuleError("insufficient stock")
    for stock, qty in need.values():
        stock.move("RESERVE", qty, order.id)
    order.status = "NEW"  # visible on KDS

def submit(order, *, by_waiter=False, repeat_to_kds=False):
    if order.session.closed:
        raise RuleError("session closed")
    if not order.lines:
        raise RuleError("empty order")
    if by_waiter or (repeat_to_kds and order.session.verified):
        _approve(order)

def claim(order, waiter_id):
    _require(order, "PENDING_APPROVAL")
    if order.waiter_id not in (None, waiter_id):
        raise RuleError("This order has already been claimed by another waiter.")
    order.waiter_id = waiter_id

def approve(order, waiter_id):
    _require(order, "PENDING_APPROVAL")
    if order.session.closed or order.waiter_id != waiter_id:
        raise RuleError("claim the order first, in an open session")
    _approve(order)
    order.session.verified = True

FLOW = {"NEW": "PREPARING", "PREPARING": "READY", "READY": "SERVED"}

def advance(order, to):
    if FLOW.get(order.status) != to:
        raise RuleError(f"cannot go {order.status} -> {to}")
    if to == "SERVED":
        for stock, qty in order.lines:
            stock.move("DEDUCT", qty, order.id)
    order.status = to

def cancel(order):
    _require(order, "PENDING_APPROVAL", "NEW", "PREPARING", "READY")
    if order.status != "PENDING_APPROVAL":
        for stock, qty in order.lines:
            stock.move("RELEASE", qty, order.id)
    order.status = "CANCELLED"

def escalate(order, now, enabled):
    due = (enabled and not order.escalated and order.waiter_id is None
           and order.status == "PENDING_APPROVAL"
           and now - order.created_at >= timedelta(seconds=90))
    order.escalated = order.escalated or due
    return due

def bill(amounts, gst_enabled=False, gst_percent=Decimal(0)):
    subtotal = money(sum(amounts, Decimal(0)))
    tax = money(subtotal * gst_percent / 100) if gst_enabled else money(0)
    return {"subtotal": subtotal, "tax": tax, "total": subtotal + tax}

def pay(total, payments, key, method, amount):
    """payments: {idempotency_key: (method, amount)}. Returns balance due."""
    if method not in ("CASH", "UPI", "CARD"):
        raise RuleError("unknown method")
    if key in payments:
        if payments[key] != (method, amount):
            raise RuleError("idempotency key reused")
    else:
        if amount <= 0 or amount > total - sum(a for _, a in payments.values()):
            raise RuleError("invalid amount")
        payments[key] = (method, amount)
    return total - sum(a for _, a in payments.values())
