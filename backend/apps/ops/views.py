import csv
import logging
from . import integrations as ig
import secrets
from datetime import date, datetime, time, timedelta
from decimal import Decimal
from zoneinfo import ZoneInfo
from django.conf import settings
from django.contrib.auth.password_validation import validate_password
from django.contrib.auth.tokens import default_token_generator
from django.core.mail import send_mail
from django.utils.encoding import force_bytes
from django.utils.http import urlsafe_base64_decode, urlsafe_base64_encode
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.token_blacklist.models import OutstandingToken, BlacklistedToken
from django.core.exceptions import ValidationError as DjangoInvalid
from django.db import transaction
from django.db.models import Count, Sum
from django.db.models.functions import TruncDate
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.text import slugify
from rest_framework.throttling import AnonRateThrottle
from rest_framework import serializers as s
from rest_framework.decorators import api_view, permission_classes, authentication_classes, throttle_classes
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import AllowAny, BasePermission
from rest_framework.response import Response
from apps.accounts.models import User
from apps.dining.models import new_token, Table, MenuItem, Session, Payment, ItemOption, Line, Refund
from apps.dining import services as sv
from apps.dining.services import totals
from django.db.models import F
from apps.dining.views import staff, valid, run, PublicThrottle
from apps.subscriptions.models import Plan, Subscription
from apps.subscriptions.services import active_plan, within_limit, has_feature
from apps.tenants.models import Tenant, Outlet, Membership
from .models import SiteMedia, CreditNote, AuditLog, Invoice, StockItem, Recipe, StockMovement, audit

MANAGE = ("OWNER", "MANAGER")

class RegisterThrottle(AnonRateThrottle):
    scope = "register"
    rate = "5/hour"
STAFF_ROLES = ["MANAGER", "WAITER", "KITCHEN", "CASHIER"]

def check_password(value):
    try:
        validate_password(value)
    except DjangoInvalid as e:
        raise ValidationError({"password": e.messages})

def new_user(email, password):
    email = email.lower()
    if User.objects.filter(email=email).exists():  # never take over an existing account
        raise ValidationError({"email": "This email is already registered."})
    check_password(password)
    return User.objects.create_user(email, password)

# ---- staff ----
class StaffIn(s.Serializer):
    email = s.EmailField()
    password = s.CharField(min_length=8, max_length=128)
    role = s.ChoiceField(STAFF_ROLES)

def check_waiter_slot(outlet):
    used = Membership.objects.filter(outlets=outlet, role="WAITER", is_active=True).count()
    if not within_limit(outlet, "max_waiters", used):
        raise PermissionDenied("Waiter limit reached or no active subscription. Upgrade your plan.")

@api_view(["GET", "POST"])
@transaction.atomic
def staff_list(request, outlet_id):
    o = staff(request.user, outlet_id, "OWNER")
    if request.method == "POST":
        d = valid(StaffIn, request)
        Outlet.objects.select_for_update(no_key=True).get(pk=o.pk)
        if d["role"] == "WAITER":
            check_waiter_slot(o)
        m = Membership.objects.create(user=new_user(d["email"], d["password"]), tenant=o.tenant, role=d["role"])
        m.outlets.add(o)
        audit(request.user, "staff.created", o.tenant, email=d["email"], role=d["role"])
    rows = Membership.objects.filter(outlets=o).select_related("user").order_by("pk")
    return Response([{"id": m.pk, "email": m.user.email, "role": m.role, "is_active": m.is_active} for m in rows])

class ActiveIn(s.Serializer):
    is_active = s.BooleanField()

@api_view(["PATCH"])
@transaction.atomic
def staff_detail(request, outlet_id, member_id):
    o = staff(request.user, outlet_id, "OWNER")
    m = get_object_or_404(Membership.objects.exclude(role="OWNER"), pk=member_id, outlets=o, tenant=o.tenant)
    active = valid(ActiveIn, request)["is_active"]
    Outlet.objects.select_for_update(no_key=True).get(pk=o.pk)
    if active and not m.is_active and m.role == "WAITER":
        check_waiter_slot(o)
    m.is_active = active
    m.save(update_fields=["is_active"])
    audit(request.user, "staff.updated", o.tenant, member=m.pk, is_active=active)
    return Response({"id": m.pk, "is_active": active})

# ---- menu and outlet settings ----
class MenuPatch(s.ModelSerializer):
    price = s.DecimalField(max_digits=10, decimal_places=2, min_value=Decimal("0.01"))

    class Meta:
        model = MenuItem
        fields = ["id", "category", "name", "price", "available"]

@api_view(["PATCH", "DELETE"])
def menu_item(request, outlet_id, item_id):
    o = staff(request.user, outlet_id, *MANAGE)
    item = get_object_or_404(MenuItem, pk=item_id, outlet=o)
    if request.method == "DELETE":  # old bills keep their own copy of name and price
        audit(request.user, "menu.deleted", o.tenant, item=item.name)
        item.delete()
        return Response(status=204)
    x = MenuPatch(item, data=request.data, partial=True)
    x.is_valid(raise_exception=True)
    x.save()
    audit(request.user, "menu.updated", o.tenant, item=item_id, changes={k: str(v) for k, v in x.validated_data.items()})
    return Response(x.data)

class SettingsIn(s.ModelSerializer):
    gstin = s.RegexField(r"^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$", allow_blank=True, required=False)
    gst_percent = s.DecimalField(max_digits=4, decimal_places=2, min_value=Decimal("0"), max_value=Decimal("28"), required=False)

    class Meta:
        model = Outlet
        fields = ["name", "address", "timezone", "gstin", "gst_percent", "upi_id", "alert_phone", "phone", "round_off"]

    upi_id = s.RegexField(r"^[\w.\-]{2,}@[A-Za-z]{2,}$", allow_blank=True, required=False)
    alert_phone = s.RegexField(r"^\d{10,15}$", allow_blank=True, required=False)

    def validate_timezone(self, value):
        try:
            ZoneInfo(value)
        except Exception:
            raise s.ValidationError("Unknown timezone.")
        return value

@api_view(["GET", "PATCH"])
def outlet_settings(request, outlet_id):
    o = staff(request.user, outlet_id, *(("OWNER",) if request.method == "PATCH" else MANAGE))
    if request.method == "PATCH":
        x = SettingsIn(o, data=request.data, partial=True)
        x.is_valid(raise_exception=True)
        x.save()
        audit(request.user, "outlet.updated", o.tenant, fields=sorted(x.validated_data))
    plan = active_plan(o)
    return Response({**SettingsIn(o).data, "plan": plan.code if plan else None, "features": plan.features if plan else {}})

# ---- invoices and reports ----
@api_view(["GET"])
def invoices(request, outlet_id):
    o = staff(request.user, outlet_id, "CASHIER", *MANAGE)
    rows = Invoice.objects.filter(outlet=o).order_by("-pk")[:200]
    return Response([{"id": i.pk, "number": i.number, "created_at": i.created_at, "total": i.data["total"]} for i in rows])

@api_view(["GET"])
def invoice(request, outlet_id, invoice_id):
    o = staff(request.user, outlet_id, "CASHIER", *MANAGE)
    i = get_object_or_404(Invoice, pk=invoice_id, outlet=o)
    return Response({"number": i.number, "created_at": i.created_at, **i.data})

@api_view(["GET"])
def sales(request, outlet_id):
    o = staff(request.user, outlet_id, *MANAGE)
    tz = ZoneInfo(o.timezone)
    today = timezone.now().astimezone(tz).date()
    try:
        first = date.fromisoformat(request.query_params.get("from") or str(today - timedelta(days=29)))
        last = date.fromisoformat(request.query_params.get("to") or str(today))
    except ValueError:
        raise ValidationError("Dates must be YYYY-MM-DD.")
    if not 0 <= (last - first).days <= 366:
        raise ValidationError("Choose a range of up to one year.")
    qs = Payment.objects.filter(session__table__outlet=o, created_at__gte=datetime.combine(first, time.min, tz),
                                created_at__lt=datetime.combine(last + timedelta(days=1), time.min, tz))
    rows = [{"date": str(r["day"]), "method": r["method"], "payments": r["n"], "total": f"{r['total']:.2f}"}
            for r in qs.annotate(day=TruncDate("created_at", tzinfo=tz)).values("day", "method")
            .annotate(n=Count("id"), total=Sum("amount")).order_by("day", "method")]
    returned = Refund.objects.filter(payment__session__table__outlet=o, created_at__gte=datetime.combine(first, time.min, tz),
                                     created_at__lt=datetime.combine(last + timedelta(days=1), time.min, tz))
    rows += [{"date": str(r["day"]), "method": r["payment__method"] + " REFUND", "payments": r["n"], "total": f"-{r['total']:.2f}"}
             for r in returned.annotate(day=TruncDate("created_at", tzinfo=tz)).values("day", "payment__method")
             .annotate(n=Count("id"), total=Sum("amount")).order_by("day")]
    if request.query_params.get("export") == "csv":
        out = HttpResponse(content_type="text/csv")
        out["Content-Disposition"] = f'attachment; filename="sales-{first}-{last}.csv"'
        w = csv.DictWriter(out, ["date", "method", "payments", "total"])
        w.writeheader()
        w.writerows(rows)
        return out
    return Response(rows)

# ---- customer ----
def customer_session(token, key):
    """Returns the open session and, for a second phone, its guest record."""
    t = get_object_or_404(Table, qr_token=token, outlet__tenant__status="ACTIVE", active=True)
    x = get_object_or_404(Session, table=t, closed_at=None)
    if key and key == x.key:
        return x, None
    return x, get_object_or_404(x.guests, key=key or "-")

def trusted(guest):  # a waiter approved something from this phone, so it is really at the table
    return not guest or guest.order_set.exclude(status__in=["PENDING_APPROVAL", "CANCELLED"]).exists()

@api_view(["GET"])
@authentication_classes([])
@permission_classes([AllowAny])
@throttle_classes([PublicThrottle])
def order_status(request, token):
    x, guest = customer_session(token, request.headers.get("X-Session-Key"))
    full = trusted(guest)
    t = totals(x)
    orders = x.orders.prefetch_related("lines").order_by("pk")
    if not full:
        orders = orders.filter(guest=guest)
    return Response({"bill_requested": bool(x.bill_requested_at),
        **{k: f"{t[k] if full else 0:.2f}" for k in ("subtotal", "cgst", "sgst", "total", "due")},
        "orders": [{"id": o.pk, "status": o.status, "lines": [{"name": l.name, "qty": l.qty} for l in o.lines.all()]}
                   for o in orders]})

@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
@throttle_classes([PublicThrottle])
def request_bill(request, token):
    x, guest = customer_session(token, request.data.get("session_key"))
    if not trusted(guest):
        raise PermissionDenied("Please wait for the waiter to approve your order.")
    Session.objects.filter(pk=x.pk, bill_requested_at=None).update(bill_requested_at=timezone.now())
    return Response({"bill_requested": True})

# ---- platform (Super Admin) ----
class SuperAdmin(BasePermission):
    def has_permission(self, request, view):
        return bool(request.user and request.user.is_authenticated and request.user.is_superuser)

class TenantIn(s.Serializer):
    name = s.CharField(max_length=120)
    slug = s.SlugField()
    outlet = s.CharField(max_length=120)
    owner_email = s.EmailField()
    password = s.CharField(min_length=8, max_length=128)

@api_view(["GET", "POST"])
@permission_classes([SuperAdmin])
@transaction.atomic
def tenants(request):
    if request.method == "POST":
        d = valid(TenantIn, request)
        if Tenant.objects.filter(slug=d["slug"]).exists():
            raise ValidationError({"slug": "Already used."})
        t = Tenant.objects.create(name=d["name"], slug=d["slug"])
        Outlet.objects.create(tenant=t, name=d["outlet"])
        Membership.objects.create(user=new_user(d["owner_email"], d["password"]), tenant=t, role="OWNER")
        audit(request.user, "tenant.created", t)
    def row(o):  # counts and renewal date for the Super Admin directory
        plan = active_plan(o)
        now = timezone.now()
        current = o.subscriptions.filter(suspended=False, starts_at__lte=now, plan=plan).order_by("-ends_at").first() if plan else None
        return {"id": o.pk, "name": o.name, "plan": getattr(plan, "code", None),
                "tables": Table.objects.filter(outlet=o, active=True).count(),
                "ends_at": current.ends_at if current else None, "cycle": current.billing_cycle if current else None}
    return Response([{"id": t.pk, "name": t.name, "status": t.status, "outlets": [row(o) for o in t.outlets.all()]}
        for t in Tenant.objects.prefetch_related("outlets").order_by("-pk")])

class StatusIn(s.Serializer):
    status = s.ChoiceField(["PENDING", "ACTIVE", "SUSPENDED"])

@api_view(["PATCH"])
@permission_classes([SuperAdmin])
def tenant_status(request, tenant_id):
    t = get_object_or_404(Tenant, pk=tenant_id)
    t.status = valid(StatusIn, request)["status"]
    t.save(update_fields=["status"])
    audit(request.user, "tenant.status", t, status=t.status)
    return Response({"id": t.pk, "status": t.status})

class SubIn(s.Serializer):
    plan = s.SlugField()
    cycle = s.ChoiceField(["monthly", "yearly"])

@api_view(["POST"])
@permission_classes([SuperAdmin])
@transaction.atomic
def subscribe(request, outlet_id):
    o = get_object_or_404(Outlet.objects.select_for_update(no_key=True), pk=outlet_id)
    d = valid(SubIn, request)
    plan = get_object_or_404(Plan, code=d["plan"])
    now = timezone.now()
    ends = now + timedelta(days=365 if d["cycle"] == "yearly" else 30)
    o.subscriptions.filter(ends_at__gt=now - timedelta(days=7)).update(suspended=True)
    Subscription.objects.create(outlet=o, plan=plan, starts_at=now, ends_at=ends, billing_cycle=d["cycle"])
    audit(request.user, "subscription.set", o.tenant, outlet=o.pk, plan=plan.code, cycle=d["cycle"])
    return Response({"plan": plan.code, "ends_at": ends})

@api_view(["GET"])
@permission_classes([SuperAdmin])
def stats(request):
    now = timezone.now()
    live = Subscription.objects.filter(suspended=False, starts_at__lte=now, ends_at__gt=now).select_related("plan")
    mrr = sum((x.plan.yearly_price / 12 if x.billing_cycle == "yearly" else x.plan.monthly_price for x in live), Decimal(0))
    return Response({"tenants": Tenant.objects.count(),
        "active_tenants": Tenant.objects.filter(status="ACTIVE").count(), "outlets": Outlet.objects.count(),
        "subscriptions": live.count(), "expiring_in_7_days": live.filter(ends_at__lte=now + timedelta(days=7)).count(),
        "mrr": f"{mrr:.2f}"})

@api_view(["GET"])
@permission_classes([SuperAdmin])
def audit_log(request):
    return Response([{"at": a.created_at, "action": a.action, "tenant": a.tenant_id, "actor": a.actor_id, "detail": a.detail}
                     for a in AuditLog.objects.order_by("-pk")[:200]])

# ---- variants and add-ons ----
class OptionIn(s.ModelSerializer):
    kind = s.ChoiceField(["VARIANT", "ADDON"])
    price = s.DecimalField(max_digits=10, decimal_places=2, min_value=Decimal("0"), required=False)

    class Meta:
        model = ItemOption
        fields = ["id", "kind", "name", "price", "active"]

@api_view(["GET", "POST"])
def options(request, outlet_id, item_id):
    o = staff(request.user, outlet_id, *MANAGE)
    item = get_object_or_404(MenuItem, pk=item_id, outlet=o)
    if request.method == "POST":
        x = OptionIn(data=request.data)
        x.is_valid(raise_exception=True)
        x.save(item=item)
    return Response(OptionIn(item.options.order_by("pk"), many=True).data)

@api_view(["PATCH"])
def option(request, outlet_id, option_id):
    o = staff(request.user, outlet_id, *MANAGE)
    x = OptionIn(get_object_or_404(ItemOption, pk=option_id, item__outlet=o), data=request.data, partial=True)
    x.is_valid(raise_exception=True)
    x.save()
    return Response(x.data)

# ---- discount and split ----
class DiscountIn(s.Serializer):
    amount = s.DecimalField(max_digits=10, decimal_places=2, min_value=Decimal("0"))
    reason = s.CharField(max_length=200)

@api_view(["POST"])
def discount(request, outlet_id, table_id):
    o = staff(request.user, outlet_id, *MANAGE)
    t = get_object_or_404(Table, pk=table_id, outlet=o)
    d = valid(DiscountIn, request)
    return run(lambda: sv.set_discount(t, request.user, d["amount"], d["reason"]))

class SplitIn(s.Serializer):
    parts = s.IntegerField(min_value=2, max_value=20, required=False)
    lines = s.ListField(child=s.IntegerField(), required=False)

@api_view(["GET", "POST"])
def split(request, outlet_id, table_id):
    """Calculator only: each share is then recorded as a normal part payment."""
    o = staff(request.user, outlet_id, "CASHIER", *MANAGE)
    if not has_feature(o, "split_bill"):
        raise PermissionDenied("Split bill needs the Growth plan.")
    x = get_object_or_404(Session, table_id=table_id, table__outlet=o, closed_at=None)
    t = totals(x)
    lines = Line.objects.filter(order__session=x).exclude(order__status__in=["PENDING_APPROVAL", "CANCELLED"])
    if request.method == "GET":
        return Response([{"id": l.pk, "name": l.name, "qty": l.qty, "amount": str(l.price * l.qty)} for l in lines])
    d = valid(SplitIn, request)
    cent = Decimal("0.01")
    if d.get("parts"):
        share = (t["due"] / d["parts"]).quantize(cent, "ROUND_DOWN")
        shares = [share] * (d["parts"] - 1)
        shares.append(t["due"] - sum(shares))
    else:
        picked = sum((l.price * l.qty for l in lines if l.pk in d.get("lines", [])), Decimal(0))
        if not picked:
            raise ValidationError("Choose items or a number of parts.")
        shares = [min((t["total"] * picked / t["subtotal"]).quantize(cent), t["due"])]
    return Response({"due": f"{t['due']:.2f}", "shares": [f"{v:.2f}" for v in shares]})

# ---- inventory (Pro) ----
def stock_outlet(user, outlet_id):
    o = staff(user, outlet_id, *MANAGE)
    if not has_feature(o, "inventory"):
        raise PermissionDenied("Inventory needs the Pro plan.")
    return o

class StockIn(s.ModelSerializer):
    class Meta:
        model = StockItem
        fields = ["id", "name", "unit", "quantity", "reserved", "reorder_level"]
        read_only_fields = ["quantity", "reserved"]  # quantity changes only through the ledger

@api_view(["GET", "POST"])
def stock(request, outlet_id):
    o = stock_outlet(request.user, outlet_id)
    if request.method == "POST":
        x = StockIn(data=request.data)
        x.is_valid(raise_exception=True)
        if StockItem.objects.filter(outlet=o, name=x.validated_data["name"]).exists():
            raise ValidationError({"name": "Already exists."})
        x.save(outlet=o)
    return Response([{**StockIn(i).data, "low": i.quantity - i.reserved <= i.reorder_level}
                     for i in StockItem.objects.filter(outlet=o).order_by("name")])

class AdjustIn(s.Serializer):
    qty = s.DecimalField(max_digits=12, decimal_places=3)

@api_view(["POST"])
@transaction.atomic
def adjust(request, outlet_id, stock_id):
    o = stock_outlet(request.user, outlet_id)
    item = get_object_or_404(StockItem, pk=stock_id, outlet=o)
    qty = valid(AdjustIn, request)["qty"]
    StockItem.objects.filter(pk=item.pk).update(quantity=F("quantity") + qty)
    StockMovement.objects.create(stock=item, kind="ADJUST", qty=qty)
    audit(request.user, "stock.adjust", o.tenant, stock=item.pk, qty=str(qty))
    item.refresh_from_db()
    return Response(StockIn(item).data)

class RecipeIn(s.Serializer):
    stock = s.IntegerField()
    qty = s.DecimalField(max_digits=12, decimal_places=3, min_value=Decimal("0.001"))

@api_view(["POST"])
def recipe(request, outlet_id, item_id):
    o = stock_outlet(request.user, outlet_id)
    item = get_object_or_404(MenuItem, pk=item_id, outlet=o)
    d = valid(RecipeIn, request)
    st = get_object_or_404(StockItem, pk=d["stock"], outlet=o)
    Recipe.objects.update_or_create(menu_item=item, stock=st, defaults={"qty": d["qty"]})
    return Response(list(Recipe.objects.filter(menu_item=item).values("stock_id", "qty")))

class PasswordIn(s.Serializer):
    old = s.CharField()
    new = s.CharField(min_length=8, max_length=128)

@api_view(["POST"])
def password(request):
    d = valid(PasswordIn, request)
    if not request.user.check_password(d["old"]):
        raise ValidationError({"old": "Wrong password."})
    check_password(d["new"])
    request.user.set_password(d["new"])
    request.user.save(update_fields=["password"])
    return Response({"changed": True})

# ---- tables ----
class TablePatch(s.Serializer):
    label = s.CharField(max_length=20, required=False)
    floor = s.CharField(max_length=40, required=False, allow_blank=True)

@api_view(["PATCH", "DELETE"])
@transaction.atomic
def table_detail(request, outlet_id, table_id):
    o = staff(request.user, outlet_id, *MANAGE)
    t = get_object_or_404(Table.objects.select_for_update(), pk=table_id, outlet=o, active=True)
    if request.method == "DELETE":
        if Session.objects.filter(table=t, closed_at=None).exists():
            raise ValidationError("Settle the open bill before removing this table.")
        t.active = False
        t.save(update_fields=["active"])
        audit(request.user, "table.removed", o.tenant, table=t.pk)
        return Response(status=204)
    d = valid(TablePatch, request)
    if Table.objects.filter(outlet=o, label=d.get("label")).exclude(pk=t.pk).exists():
        raise ValidationError({"label": "Already used."})
    for k, v in d.items():
        setattr(t, k, v)
    t.save()
    return Response({"id": t.pk, "label": t.label, "floor": t.floor})

@api_view(["POST"])
def rotate_qr(request, outlet_id, table_id):
    o = staff(request.user, outlet_id, *MANAGE)
    t = get_object_or_404(Table, pk=table_id, outlet=o, active=True)
    t.qr_token = new_token()  # the old printed QR stops working at once
    t.save(update_fields=["qr_token"])
    audit(request.user, "qr.rotated", o.tenant, table=t.pk)
    return Response({"qr_token": t.qr_token})

# ---- new outlet, registration, plans ----
class OutletIn(s.Serializer):
    name = s.CharField(max_length=120)

@api_view(["POST"])
def add_outlet(request, outlet_id):
    o = staff(request.user, outlet_id, "OWNER")
    if not has_feature(o, "multi_outlet"):
        raise PermissionDenied("More outlets need the Pro plan.")
    new = Outlet.objects.create(tenant=o.tenant, name=valid(OutletIn, request)["name"])
    audit(request.user, "outlet.created", o.tenant, outlet=new.pk)
    return Response({"id": new.pk, "name": new.name})

class RegisterIn(s.Serializer):
    name = s.CharField(max_length=120)
    outlet = s.CharField(max_length=120)
    email = s.EmailField()
    password = s.CharField(min_length=8, max_length=128)

@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
@throttle_classes([RegisterThrottle])
@transaction.atomic
def register(request):
    d = valid(RegisterIn, request)
    slug = f"{slugify(d['name'])[:40] or 'restaurant'}-{secrets.token_hex(3)}"
    t = Tenant.objects.create(name=d["name"], slug=slug)  # PENDING until Super Admin approves
    Outlet.objects.create(tenant=t, name=d["outlet"])
    Membership.objects.create(user=new_user(d["email"], d["password"]), tenant=t, role="OWNER")
    audit(None, "tenant.registered", t)
    return Response({"status": "PENDING"}, status=201)

class PlanIn(s.ModelSerializer):
    monthly_price = s.DecimalField(max_digits=10, decimal_places=2, min_value=Decimal("0"))
    yearly_price = s.DecimalField(max_digits=10, decimal_places=2, min_value=Decimal("0"))
    features = s.DictField(required=False)

    class Meta:
        model = Plan
        fields = ["id", "code", "monthly_price", "yearly_price", "features"]

    def validate_features(self, value):
        for k, v in value.items():
            limit = k.startswith("max_")
            ok = (v is None or (type(v) is int and v >= 0)) if limit else type(v) is bool
            if not ok:
                raise s.ValidationError(f"Bad value for {k}.")
        return value

@api_view(["GET", "POST"])
@permission_classes([SuperAdmin])
def plans(request):
    if request.method == "POST":
        x = PlanIn(data=request.data)
        x.is_valid(raise_exception=True)
        x.save()
        audit(request.user, "plan.created", code=x.data["code"])
    return Response(PlanIn(Plan.objects.order_by("monthly_price"), many=True).data)

@api_view(["PATCH"])
@permission_classes([SuperAdmin])
def plan_detail(request, plan_id):
    x = PlanIn(get_object_or_404(Plan, pk=plan_id), data=request.data, partial=True)
    x.is_valid(raise_exception=True)
    x.save()
    audit(request.user, "plan.updated", code=x.data["code"])
    return Response(x.data)

# ---- item and category report ----
@api_view(["GET"])
def item_sales(request, outlet_id):
    o = staff(request.user, outlet_id, *MANAGE)
    tz = ZoneInfo(o.timezone)
    today = timezone.now().astimezone(tz).date()
    try:
        first = date.fromisoformat(request.query_params.get("from") or str(today - timedelta(days=29)))
        last = date.fromisoformat(request.query_params.get("to") or str(today))
    except ValueError:
        raise ValidationError("Dates must be YYYY-MM-DD.")
    lines = Line.objects.filter(order__session__table__outlet=o, order__status="SERVED",
        order__created_at__gte=datetime.combine(first, time.min, tz),
        order__created_at__lt=datetime.combine(last + timedelta(days=1), time.min, tz)).select_related("item")
    items, categories = {}, {}
    for l in lines.iterator(chunk_size=2000):
        value = l.price * l.qty
        for bucket, key in ((items, l.name), (categories, l.item.category if l.item else "Uncategorised")):
            row = bucket.setdefault(key, [0, Decimal(0)])
            row[0] += l.qty
            row[1] += value
    pack = lambda d: [{"name": k, "qty": q, "value": f"{v:.2f}"} for k, (q, v) in sorted(d.items(), key=lambda r: -r[1][1])]
    return Response({"items": pack(items), "categories": pack(categories)})  # before discount and tax

# ---- food image ----
class ImageIn(s.Serializer):
    image = s.ImageField()

@api_view(["POST", "DELETE"])
def menu_image(request, outlet_id, item_id):
    o = staff(request.user, outlet_id, *MANAGE)
    item = get_object_or_404(MenuItem, pk=item_id, outlet=o)
    if request.method == "DELETE":
        item.image.delete()
        return Response(status=204)
    f = valid(ImageIn, request)["image"]
    ext = {"JPEG": "jpg", "PNG": "png", "WEBP": "webp"}.get(f.image.format)
    if not ext or f.size > 2 * 1024 * 1024:
        raise ValidationError({"image": "Use a JPG, PNG or WEBP under 2 MB."})
    item.image.delete(save=False)
    item.image.save(f"{secrets.token_hex(12)}.{ext}", f)  # our own name, never the uploaded one
    return Response({"image": item.image.url})

# ---- logout and password reset ----
@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
def logout(request):
    try:
        RefreshToken(request.data.get("refresh", "")).blacklist()
    except TokenError:
        pass  # already unusable
    return Response(status=204)

class EmailIn(s.Serializer):
    email = s.EmailField()

@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
@throttle_classes([RegisterThrottle])
def reset_request(request):
    user = User.objects.filter(email=valid(EmailIn, request)["email"].lower(), is_active=True).first()
    if user:
        link = f"{settings.FRONTEND_URL}/reset/{urlsafe_base64_encode(force_bytes(user.pk))}/{default_token_generator.make_token(user)}"
        try:
            if ig.load("smtp"):
                ig.mail("Reset your DineOS password", "Open this link to set a new password:\n" + link, user.email)
            else:
                send_mail("Reset your DineOS password", "Open this link to set a new password:\n" + link, None, [user.email])
        except Exception:
            logging.getLogger(__name__).warning("reset email not sent", exc_info=True)
    return Response({"detail": "If that account exists, a reset link has been sent."})

class ResetIn(s.Serializer):
    uid = s.CharField()
    token = s.CharField()
    new = s.CharField(min_length=8, max_length=128)

@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
@throttle_classes([PublicThrottle])
def reset_confirm(request):
    d = valid(ResetIn, request)
    try:
        user = User.objects.get(pk=urlsafe_base64_decode(d["uid"]).decode())
    except (User.DoesNotExist, ValueError):
        user = None
    if not user or not default_token_generator.check_token(user, d["token"]):
        raise ValidationError("This reset link is invalid or has expired.")
    check_password(d["new"])
    user.set_password(d["new"])
    user.save(update_fields=["password"])
    for t in OutstandingToken.objects.filter(user=user):  # sign out every device
        BlacklistedToken.objects.get_or_create(token=t)
    return Response({"changed": True})

# ---- waiters, branding, login photo, credit notes ----
def save_image(field, request):
    f = valid(ImageIn, request)["image"]
    ext = {"JPEG": "jpg", "PNG": "png", "WEBP": "webp"}.get(f.image.format)
    if not ext or f.size > 4 * 1024 * 1024:
        raise ValidationError({"image": "Use a JPG, PNG or WEBP under 4 MB."})
    field.delete(save=False)
    field.save(f"{secrets.token_hex(12)}.{ext}", f)

@api_view(["GET"])
def waiters(request, outlet_id):
    o = staff(request.user, outlet_id, *MANAGE)
    rows = Membership.objects.filter(outlets=o, role="WAITER", is_active=True).select_related("user")
    return Response([{"id": m.pk, "user": m.user_id, "email": m.user.email} for m in rows])

@api_view(["GET"])
def branding(request, outlet_id):
    o = staff(request.user, outlet_id, "OWNER", "MANAGER", "CASHIER", "WAITER", "KITCHEN")
    return Response({"name": o.name, "upi_id": o.upi_id, "banner": o.banner.url if o.banner else None})

@api_view(["POST", "DELETE"])
def banner(request, outlet_id):
    o = staff(request.user, outlet_id, *MANAGE)
    if request.method == "DELETE":
        o.banner.delete()
    else:
        save_image(o.banner, request)
    audit(request.user, "outlet.banner", o.tenant, outlet=o.pk)
    return Response({"banner": o.banner.url if o.banner else None})

@api_view(["GET"])
@authentication_classes([])
@permission_classes([AllowAny])
def login_photo(request):
    m = SiteMedia.objects.filter(key="login").first()
    return Response({"image": m.image.url if m and m.image else None})

@api_view(["POST", "DELETE"])
@permission_classes([SuperAdmin])
def set_login_photo(request):
    if request.method == "DELETE":
        for m in SiteMedia.objects.filter(key="login"):
            m.image.delete(save=False)
            m.delete()
        return Response(status=204)
    m = SiteMedia.objects.filter(key="login").first() or SiteMedia(key="login")
    save_image(m.image, request)
    audit(request.user, "platform.login_photo")
    return Response({"image": m.image.url})

@api_view(["GET"])
def credit_notes(request, outlet_id):
    o = staff(request.user, outlet_id, "CASHIER", *MANAGE)
    return Response([{"id": c.pk, "number": c.number, "created_at": c.created_at, **c.data}
                     for c in CreditNote.objects.filter(outlet=o).order_by("-pk")[:100]])
