import csv, io, re
from decimal import Decimal, InvalidOperation
from django.db import transaction
from django.shortcuts import get_object_or_404
from rest_framework import serializers as s
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response
from apps.dining import services as sv
from apps.dining.models import Table, MenuItem, Session
from apps.dining.views import staff, valid, run
from apps.subscriptions.services import within_limit
from apps.tenants.models import Outlet
from . import integrations as ig
from .models import Integration, audit
from .views import SuperAdmin, MANAGE

# ---- integrations ----
def listing(outlet, kinds):
    rows = {r.kind: r for r in Integration.objects.filter(outlet=outlet)}
    return [{"kind": k, "fields": ig.KINDS[k][0], "secret_fields": ig.KINDS[k][1], "connected": k in rows,
             "config": rows[k].config if k in rows else {}, "enabled": rows[k].enabled if k in rows else False,
             "last_status": rows[k].last_status if k in rows else "", "last_error": rows[k].last_error if k in rows else ""}
            for k in kinds]

def handle(request, outlet, kinds, kind):
    if kind not in kinds:
        raise ValidationError("Unknown service.")
    if request.method == "DELETE":
        Integration.objects.filter(outlet=outlet, kind=kind).delete()
        audit(request.user, "integration.removed", outlet and outlet.tenant, kind=kind)
        return Response(listing(outlet, kinds))
    public, hidden = ig.KINDS[kind]
    row = Integration.objects.filter(outlet=outlet, kind=kind).first() or Integration(outlet=outlet, kind=kind)
    data = request.data
    config = {k: str(data.get(k, row.config.get(k, ""))).strip()[:300] for k in public}
    old = ig.secrets_of(row)
    keys = {k: str(data.get(k) or old.get(k, "")).strip()[:500] for k in hidden}  # blank keeps the saved key
    if kind == "webhook":
        keys["secret"] = keys["secret"] or ig.secrets.token_hex(24)
        try:
            ig.check_url(config["url"])
        except ValueError as e:
            raise ValidationError({"url": str(e)})
    missing = [k for k in public + hidden if not {**config, **keys}[k] and k not in ("port", "from_email", "template")]
    if missing:
        raise ValidationError("Fill in: " + ", ".join(missing))
    # a changed destination must come with a freshly typed secret, so a saved key cannot be redirected elsewhere
    if kind == "smtp" and row.pk and config["host"] != row.config.get("host") and not data.get("password"):
        raise ValidationError("Enter the password again for the new mail server.")
    row.config, row.secret, row.enabled, row.last_status, row.last_error = config, ig.seal(keys), True, "", ""
    row.save()
    audit(request.user, "integration.saved", outlet and outlet.tenant, kind=kind)
    shown = keys["secret"] if kind == "webhook" and keys["secret"] != old.get("secret") else None
    return Response({"items": listing(outlet, kinds), "webhook_secret": shown})

def run_test(request, outlet, kind):
    row = get_object_or_404(Integration, outlet=outlet, kind=kind)
    try:
        ig.test(kind, {**row.config, **ig.secrets_of(row)}, request.user)
        row.last_status, row.last_error = "ok", ""
    except Exception as e:
        row.last_status, row.last_error = "failed", str(e)[:200]
    row.save(update_fields=["last_status", "last_error"])
    return Response({"ok": row.last_status == "ok", "error": row.last_error})

OUTLET_KINDS, PLATFORM_KINDS = ["webhook", "whatsapp", "razorpay"], ["smtp", "whatsapp"]

@api_view(["GET"])
def outlet_integrations(request, outlet_id):
    return Response(listing(staff(request.user, outlet_id, "OWNER"), OUTLET_KINDS))

@api_view(["POST", "DELETE"])
def outlet_integration(request, outlet_id, kind):
    return handle(request, staff(request.user, outlet_id, "OWNER"), OUTLET_KINDS, kind)

@api_view(["POST"])
def outlet_test(request, outlet_id, kind):
    return run_test(request, staff(request.user, outlet_id, "OWNER"), kind)

@api_view(["GET"])
@permission_classes([SuperAdmin])
def platform_integrations(request):
    return Response(listing(None, PLATFORM_KINDS))

@api_view(["POST", "DELETE"])
@permission_classes([SuperAdmin])
def platform_integration(request, kind):
    return handle(request, None, PLATFORM_KINDS, kind)

@api_view(["POST"])
@permission_classes([SuperAdmin])
def platform_test(request, kind):
    return run_test(request, None, kind)

# ---- Razorpay payment link: the amount is recorded only after Razorpay confirms it ----
def gateway(user, outlet_id, table_id):
    o = staff(user, outlet_id, "CASHIER", *MANAGE)
    t = get_object_or_404(Table, pk=table_id, outlet=o)
    cfg = ig.load("razorpay", o.pk)
    if not cfg:
        raise ValidationError("Connect Razorpay under Integrations first.")
    return o, t, cfg

@api_view(["POST"])
def pay_link(request, outlet_id, table_id):
    o, t, cfg = gateway(request.user, outlet_id, table_id)
    x = get_object_or_404(Session, table=t, closed_at=None)
    if x.orders.exclude(status__in=["SERVED", "CANCELLED"]).exists():
        raise ValidationError("Serve or cancel all orders before payment.")
    due = sv.totals(x)["due"]
    if due < 1:
        raise ValidationError("Nothing to collect.")
    try:
        link = ig.razorpay(cfg, "payment_links", {"amount": int(due * 100), "currency": "INR",
            "description": f"{o.name}, table {t.label}", "notes": {"session": str(x.pk)}})
    except Exception:
        raise ValidationError("Razorpay did not accept the request. Test the connection under Integrations.")
    return Response({"id": link["id"], "url": link["short_url"], "amount": str(due)})

@api_view(["POST"])
def pay_link_check(request, outlet_id, table_id):
    o, t, cfg = gateway(request.user, outlet_id, table_id)
    link_id = str(request.data.get("id", ""))
    if not re.fullmatch(r"plink_[A-Za-z0-9]+", link_id):
        raise ValidationError("Unknown payment link.")
    try:
        link = ig.razorpay(cfg, "payment_links/" + link_id)
    except Exception:
        raise ValidationError("Could not reach Razorpay. Try again.")
    x = get_object_or_404(Session, pk=int(link.get("notes", {}).get("session") or 0), table=t)
    if link.get("status") != "paid":
        return Response({"paid": False, "status": link.get("status")})
    amount = Decimal(link["amount_paid"]) / 100
    return run(lambda: {"paid": True, "bill": sv.pay(t, x.pk, request.user, "UPI", amount, link_id)})

# ---- customer details on the bill ----
class CustomerIn(s.Serializer):
    customer_name = s.CharField(max_length=80, allow_blank=True, required=False)
    customer_phone = s.RegexField(r"^[\d+ ]{8,15}$", allow_blank=True, required=False)
    customer_gstin = s.RegexField(r"^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$", allow_blank=True, required=False)

@api_view(["POST"])
def customer(request, outlet_id, table_id):
    o = staff(request.user, outlet_id, "CASHIER", *MANAGE)
    x = get_object_or_404(Session, table_id=table_id, table__outlet=o, closed_at=None)
    for k, v in valid(CustomerIn, request).items():
        setattr(x, k, v)
    x.save(update_fields=["customer_name", "customer_phone", "customer_gstin"])
    return Response({"saved": True})

# ---- bulk entry ----
def read_rows(request):
    f = request.FILES.get("file")
    if not f:
        rows = request.data.get("rows")
        if not isinstance(rows, list):
            raise ValidationError("Choose a file.")
        return rows
    if f.size > 2 * 1024 * 1024:
        raise ValidationError("The file must be under 2 MB.")
    try:
        if f.name.lower().endswith(".xlsx"):
            from openpyxl import load_workbook
            book = load_workbook(f, read_only=True, data_only=True)
            # the tab that was open when the file was saved, else the first tab that looks like a menu
            tables = ([tuple(r) for r in ws.iter_rows(values_only=True)] for ws in [book.active, *book.worksheets])
        else:
            tables = [list(csv.reader(io.StringIO(f.read().decode("utf-8-sig"))))]
        for table in tables:
            for at, row in enumerate(table[:10]):  # titles may sit above the header
                head = [str(c or "").strip().lower() for c in row]
                head = ["name" if h in ("item_name", "item name", "item") else h for h in head]
                if {"category", "name", "price"} <= set(head):
                    rows = [dict(zip(head, r)) for r in table[at + 1:] if any(c not in (None, "") for c in r)]
                    off = lambda r: str(r.get("is_available", "")).strip().lower() in ("false", "no", "0")
                    return [{**r, "_row": at + 2 + n, "_available": not off(r)} for n, r in enumerate(rows)]
    except Exception:
        raise ValidationError({"detail": "The file could not be read. Use .xlsx or .csv."})
    raise ValidationError({"detail": "No header row found. The file needs the columns category, name (or item_name) and price."})

@api_view(["POST"])
@transaction.atomic
def import_menu(request, outlet_id):
    o = staff(request.user, outlet_id, *MANAGE)
    rows = read_rows(request)
    if not 0 < len(rows) <= 1000:
        raise ValidationError("Send between 1 and 1000 items.")
    clean, errors, seen = [], [], set()
    for n, r in enumerate(rows, 2):
        n = r.get("_row", n) if isinstance(r, dict) else n
        get = lambda k: str(r.get(k) if isinstance(r, dict) and r.get(k) is not None else "").strip()
        name, category, station = get("name"), get("category"), get("station").upper() or "KITCHEN"
        try:
            price = Decimal(get("price")).quantize(Decimal("0.01"))
        except InvalidOperation:
            price = Decimal(0)
        problem = ("name is missing" if not name else "name is too long" if len(name) > 120 else
                   "category is missing" if not category or len(category) > 80 else
                   "price must be above 0" if not 0 < price < 1000000 else
                   "station must be KITCHEN, BAR or DESSERT" if station not in ("KITCHEN", "BAR", "DESSERT") else
                   "this name appears twice" if name.lower() in seen else "")
        seen.add(name.lower())
        if problem:
            errors.append(f"Row {n}: {problem}")
        extra = {"available": r["_available"]} if isinstance(r, dict) and "is_available" in r else {}
        clean.append((name, {"category": category, "price": price, "station": station, **extra}))
    if errors:  # nothing is saved unless every row is good
        raise ValidationError({"detail": "Nothing was imported. " + "; ".join(errors[:10])})
    Outlet.objects.select_for_update(no_key=True).get(pk=o.pk)
    old = {m.name.lower(): m for m in MenuItem.objects.filter(outlet=o)}
    added = 0
    for name, values in clean:
        item = old.get(name.lower())
        if item:
            MenuItem.objects.filter(pk=item.pk).update(**values)
        else:
            MenuItem.objects.create(outlet=o, name=name, **values)
            added += 1
    audit(request.user, "menu.imported", o.tenant, added=added, updated=len(clean) - added)
    return Response({"added": added, "updated": len(clean) - added})

class RangeIn(s.Serializer):
    start = s.IntegerField(min_value=1, max_value=999)
    end = s.IntegerField(min_value=1, max_value=999)
    floor = s.CharField(max_length=40, required=False, allow_blank=True)

@api_view(["POST"])
@transaction.atomic
def bulk_tables(request, outlet_id):
    o = staff(request.user, outlet_id, *MANAGE)
    d = valid(RangeIn, request)
    if not 0 <= d["end"] - d["start"] < 200:
        raise ValidationError("Choose a range of up to 200 tables.")
    Outlet.objects.select_for_update(no_key=True).get(pk=o.pk)
    have = set(Table.objects.filter(outlet=o, active=True).values_list("label", flat=True))
    new = [str(n) for n in range(d["start"], d["end"] + 1) if str(n) not in have]
    if new and not within_limit(o, "max_tables", len(have) + len(new) - 1):
        raise PermissionDenied("This range is more than your plan's table limit.")
    for label in new:
        Table.objects.update_or_create(outlet=o, label=label, defaults={"floor": d.get("floor", ""), "active": True})
    return Response({"added": len(new)})
