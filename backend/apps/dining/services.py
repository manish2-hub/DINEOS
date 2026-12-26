from datetime import timedelta
from decimal import Decimal, ROUND_HALF_UP
from django.db import transaction
from django.utils import timezone
from apps.subscriptions.services import has_feature
from apps.ops.invoices import make_invoice, make_credit_note
from apps.ops.whatsapp import order_alert
from apps.ops.integrations import emit
from apps.ops.models import audit
from apps.ops.stock import sync_stock
from .models import Table, MenuItem, Session, Order, Line, Payment, Refund, Guest

class Rule(Exception):
    pass

def _lock_table(table_id):
    return Table.objects.select_for_update().get(pk=table_id)

def add_lines(order, menu, items):
    for i in items:
        item = menu[i["id"]]
        ids = i.get("options", [])
        options = list(item.options.filter(pk__in=ids, active=True).order_by("kind", "pk"))
        if len(options) != len(set(ids)) or sum(o.kind == "VARIANT" for o in options) > 1:
            raise Rule("Invalid choice for " + item.name)
        name = item.name + (" (" + ", ".join(o.name for o in options) + ")" if options else "")
        Line.objects.create(order=order, item=item, station=item.station, name=name[:250],
            price=item.price + sum(o.price for o in options), qty=i["qty"], note=i.get("note", ""))

@transaction.atomic
def place(table, items, idem_key, session_key="", waiter=None):
    table = _lock_table(table.pk)
    session = Session.objects.filter(table=table, closed_at=None).first()
    guest = session.guests.filter(key=session_key).first() if session and session_key else None
    if session_key and not guest and (not session or session.key != session_key):
        raise Rule("This session is closed. Scan the QR again.")
    if not session:
        outlet = table.outlet
        taxed = outlet.gstin and has_feature(outlet, "gst_billing")
        session = Session.objects.create(table=table, tax_percent=outlet.gst_percent if taxed else 0, round_off=outlet.round_off)
    owner = not guest and (session_key == session.key or (not session_key and not session.orders.exists()))
    if not waiter and not owner and not guest:
        guest = Guest.objects.create(session=session)
    old = session.orders.filter(idem_key=idem_key).first()
    if old:
        return old
    menu = MenuItem.objects.filter(outlet=table.outlet, available=True).in_bulk([i["id"] for i in items])
    if any(i["id"] not in menu for i in items):
        raise Rule("An item is unavailable.")
    direct = waiter or (session_key == session.key and session.verified and has_feature(table.outlet, "repeat_to_kds"))
    order = Order.objects.create(guest=guest, session=session, idem_key=idem_key, waiter=waiter,
        source="WAITER" if waiter else "QR", status="NEW" if direct else "PENDING_APPROVAL")
    add_lines(order, menu, items)
    sync_stock(order, table.outlet)
    emit(table.outlet_id, "order.created", {"order": order.pk, "table": table.label, "status": order.status,
        "items": [{"name": l.name, "qty": l.qty} for l in order.lines.all()]})
    if order.status == "PENDING_APPROVAL" and has_feature(table.outlet, "whatsapp"):
        transaction.on_commit(lambda: order_alert(table.outlet.alert_phone, table.outlet_id, table.outlet.name, table.label))
    return order

FLOW = {"NEW": "PREPARING", "PREPARING": "READY", "READY": "SERVED"}

@transaction.atomic
def act(order_id, outlet, user, action):
    table_id = Order.objects.values_list("session__table_id", flat=True).get(pk=order_id, session__table__outlet=outlet)
    _lock_table(table_id)  # same lock order as place() and pay()
    order = Order.objects.select_for_update(of=("self",)).get(pk=order_id, session__table__outlet=outlet)
    pending = order.status == "PENDING_APPROVAL"
    if action == "claim" and pending:
        if order.waiter_id not in (None, user.id):
            raise Rule("This order has already been claimed by another waiter.")
        order.waiter = user
    elif action == "approve" and pending and order.waiter_id == user.id:
        order.status = "NEW"
        # only the phone that opened the session holds its key, so only its first order verifies it
        if not Order.objects.filter(session_id=order.session_id, pk__lt=order.pk).exists():
            Session.objects.filter(pk=order.session_id).update(verified=True)
    elif action == "advance" and order.status in FLOW:
        order.status = FLOW[order.status]
    elif action == "cancel" and order.status in ("PENDING_APPROVAL", "NEW"):
        order.status = "CANCELLED"
    else:
        raise Rule("Action not allowed for this order.")
    order.save(update_fields=["waiter", "status"])
    if order.status in ("PREPARING", "READY", "SERVED"):
        order.lines.update(status="NEW" if order.status == "PREPARING" else "READY")
        if order.status == "PREPARING":
            order.lines.update(status="PREPARING")
    sync_stock(order, outlet)
    emit(outlet.pk, "order.updated", {"order": order.pk, "status": order.status})
    if order.status == "CANCELLED":
        audit(user, "order.cancelled", outlet.tenant, order=order.pk)
    if order.status == "CANCELLED" and not Order.objects.filter(session_id=order.session_id).exclude(status="CANCELLED").exists():
        Session.objects.filter(pk=order.session_id).update(closed_at=timezone.now())  # free the table
    return order

def totals(session):
    lines = Line.objects.filter(order__session=session).exclude(order__status__in=["PENDING_APPROVAL", "CANCELLED"])
    subtotal = sum((l.price * l.qty for l in lines), Decimal(0))
    discount = min(session.discount, subtotal)
    taxable = subtotal - discount
    half = (taxable * session.tax_percent / 200).quantize(Decimal("0.01"), ROUND_HALF_UP)  # CGST = SGST
    total = taxable + 2 * half
    exact = total
    if session.round_off:
        total = total.quantize(Decimal("1"), ROUND_HALF_UP)
    paid = sum((p.amount for p in session.payments.all()), Decimal(0))
    paid -= sum((r.amount for r in Refund.objects.filter(payment__session=session)), Decimal(0))
    return {"lines": [{"name": l.name, "qty": l.qty, "amount": l.price * l.qty} for l in lines], "session": session.pk, "subtotal": subtotal, "discount": discount, "cgst": half, "sgst": half, "total": total, "round_off": total - exact,
            "paid": paid, "due": total - paid, "bill_requested": bool(session.bill_requested_at)}

@transaction.atomic
def pay(table, session_id, user, method, amount, idem_key):
    _lock_table(table.pk)
    session = Session.objects.get(pk=session_id, table=table)
    old = session.payments.filter(idem_key=idem_key).first()
    if old:
        if (old.method, old.amount) != (method, amount):
            raise Rule("Idempotency key reused.")
        return totals(session)
    if session.closed_at:
        raise Rule("Session already closed.")
    if session.orders.exclude(status__in=["SERVED", "CANCELLED"]).exists():
        raise Rule("Serve or cancel all orders before payment.")
    if amount > totals(session)["due"]:
        raise Rule("Amount exceeds balance.")
    Payment.objects.create(session=session, method=method, amount=amount, idem_key=idem_key, recorded_by=user)
    result = totals(session)
    if result["due"] == 0:
        session.closed_at = timezone.now()
        session.save(update_fields=["closed_at"])
        make_invoice(session, result, user.email)
    emit(session.table.outlet_id, "payment.recorded", {"table": session.table.label, "method": method, "amount": amount, "due": result["due"]})
    audit(user, "payment.recorded", session.table.outlet.tenant, session=session.pk, method=method, amount=str(amount))
    return result

def escalate(outlet):
    """Flag QR orders nobody claimed within 90 seconds. Safe to run repeatedly."""
    if not has_feature(outlet, "escalation"):
        return 0
    return Order.objects.filter(session__table__outlet=outlet, status="PENDING_APPROVAL", waiter=None,
        escalated_at=None, created_at__lte=timezone.now() - timedelta(seconds=90)).update(escalated_at=timezone.now())

@transaction.atomic
def set_discount(table, user, amount, reason):
    _lock_table(table.pk)
    session = Session.objects.get(table=table, closed_at=None)
    if session.orders.exclude(status__in=["SERVED", "CANCELLED"]).exists():
        raise Rule("Serve or cancel all orders before a discount.")
    session.discount = amount
    result = totals(session)
    if amount >= result["subtotal"] or result["total"] < result["paid"]:
        raise Rule("Discount is too large.")
    session.save(update_fields=["discount"])
    audit(user, "bill.discount", table.outlet.tenant, session=session.pk, amount=str(amount), reason=reason)
    return result

def _locked_order(order_id, outlet):
    table_id = Order.objects.values_list("session__table_id", flat=True).get(pk=order_id, session__table__outlet=outlet)
    _lock_table(table_id)
    return Order.objects.select_for_update(of=("self",)).get(pk=order_id)

@transaction.atomic
def edit_order(order_id, outlet, user, items):
    order = _locked_order(order_id, outlet)
    if order.status != "PENDING_APPROVAL" or order.waiter_id != user.id:
        raise Rule("Claim the order first. Only pending orders can be edited.")
    menu = MenuItem.objects.filter(outlet=outlet, available=True).in_bulk([i["id"] for i in items])
    if any(i["id"] not in menu for i in items):
        raise Rule("An item is unavailable.")
    before = [f"{l.qty} x {l.name}" for l in order.lines.all()]
    order.lines.all().delete()
    add_lines(order, menu, items)
    audit(user, "order.edited", outlet.tenant, order=order.pk, before=before)
    return order

@transaction.atomic
def assign(order_id, outlet, user, waiter):
    order = _locked_order(order_id, outlet)
    if order.status != "PENDING_APPROVAL":
        raise Rule("Only pending orders can be assigned.")
    order.waiter = waiter
    order.save(update_fields=["waiter"])
    audit(user, "order.assigned", outlet.tenant, order=order.pk, waiter=waiter.pk)
    return order

@transaction.atomic
def refund(payment_id, outlet, user, amount, reason, idem_key):
    """On an open bill this undoes a wrong entry; on a closed one it records money returned."""
    p = Payment.objects.get(pk=payment_id, session__table__outlet=outlet)
    _lock_table(p.session.table_id)
    if not p.refunds.filter(idem_key=idem_key).exists():
        if amount > p.amount - sum((r.amount for r in p.refunds.all()), Decimal(0)):
            raise Rule("Refund is more than the remaining payment.")
        made = Refund.objects.create(payment=p, amount=amount, reason=reason, idem_key=idem_key, recorded_by=user)
        make_credit_note(made)
        audit(user, "payment.refunded", outlet.tenant, payment=p.pk, amount=str(amount), reason=reason)
    return totals(p.session)

@transaction.atomic
def advance_line(order_id, line_id, outlet):
    order = _locked_order(order_id, outlet)
    line = order.lines.get(pk=line_id)
    if order.status not in ("NEW", "PREPARING") or line.status == "READY":
        raise Rule("This item cannot move forward.")
    line.status = "PREPARING" if line.status == "NEW" else "READY"
    line.save(update_fields=["status"])
    order.status = "PREPARING" if order.lines.exclude(status="READY").exists() else "READY"
    order.save(update_fields=["status"])
    return order
