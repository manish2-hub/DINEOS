from zoneinfo import ZoneInfo
from django.utils import timezone
from apps.tenants.models import Outlet
from decimal import Decimal, ROUND_HALF_UP
from .models import Invoice, CreditNote

def make_invoice(session, totals, cashier=""):
    """Idempotent. Call inside a transaction that already holds the table lock."""
    old = Invoice.objects.filter(session=session).first()
    if old:
        return old
    outlet = Outlet.objects.select_for_update(no_key=True).get(pk=session.table.outlet_id)
    day = timezone.now().astimezone(ZoneInfo(outlet.timezone))
    start = day.year if day.month >= 4 else day.year - 1  # Indian financial year
    prefix = f"{outlet.pk}-{start % 100}{(start + 1) % 100}-"
    seq = Invoice.objects.filter(outlet=outlet, number__startswith=prefix).count() + 1
    at = session.table.outlet
    lines = [{"name": l.name, "qty": l.qty, "price": str(l.price), "amount": str(l.price * l.qty)}
             for o in session.orders.exclude(status__in=["CANCELLED", "PENDING_APPROVAL"]).order_by("pk")
             for l in o.lines.all()]
    data = {"outlet": outlet.name, "address": outlet.address, "table": session.table.label,
            "gstin": outlet.gstin if session.tax_percent else "", "tax_percent": str(session.tax_percent),
            "lines": lines, **{k: f"{totals[k]:.2f}" for k in ("subtotal", "discount", "cgst", "sgst", "round_off", "total")},
            "phone": at.phone, "upi_id": outlet.upi_id, "cashier": cashier, "customer_name": session.customer_name,
            "customer_phone": session.customer_phone, "customer_gstin": session.customer_gstin}
    return Invoice.objects.create(outlet=outlet, session=session, number=f"{prefix}{seq:05d}", data=data)

def make_credit_note(refund):
    """A refund against an invoiced bill. Call inside the refund's transaction."""
    invoice = Invoice.objects.filter(session_id=refund.payment.session_id).first()
    if not invoice:
        return None
    outlet = Outlet.objects.select_for_update(no_key=True).get(pk=invoice.outlet_id)
    day = timezone.now().astimezone(ZoneInfo(outlet.timezone))
    start = day.year if day.month >= 4 else day.year - 1
    prefix = f"CN{outlet.pk}-{start % 100}{(start + 1) % 100}-"
    seq = CreditNote.objects.filter(outlet=outlet, number__startswith=prefix).count() + 1
    rate = Decimal(invoice.data["tax_percent"])
    half = ((refund.amount - refund.amount * 100 / (100 + rate)) / 2).quantize(Decimal("0.01"), ROUND_HALF_UP)
    data = {"outlet": invoice.data["outlet"], "gstin": invoice.data["gstin"], "invoice_number": invoice.number,
            "reason": refund.reason, "taxable": f"{refund.amount - 2 * half:.2f}", "cgst": f"{half:.2f}",
            "sgst": f"{half:.2f}", "total": f"{refund.amount:.2f}"}
    return CreditNote.objects.create(outlet=outlet, invoice=invoice, refund=refund, number=f"{prefix}{seq:05d}", data=data)
