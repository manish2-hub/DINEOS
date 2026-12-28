from decimal import Decimal
from django.db import transaction
from django.shortcuts import get_object_or_404
from rest_framework import serializers as s
from rest_framework.decorators import api_view, permission_classes, authentication_classes, throttle_classes
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle
from apps.tenants.selectors import outlets_for
from apps.tenants.models import Outlet, Membership
from apps.subscriptions.services import within_limit, has_feature
from . import services as sv
from .reports import dashboard
from .models import Table, MenuItem, Session, Order, Payment, Line, ItemOption

class Item(s.Serializer):
    id = s.IntegerField()
    qty = s.IntegerField(min_value=1, max_value=50)
    note = s.CharField(max_length=200, required=False, allow_blank=True)
    options = s.ListField(child=s.IntegerField(), required=False, max_length=10)

class OrderIn(s.Serializer):
    items = Item(many=True, allow_empty=False)
    idem_key = s.CharField(max_length=64)
    session_key = s.CharField(max_length=64, required=False, allow_blank=True)

class PayIn(s.Serializer):
    session = s.IntegerField()
    method = s.ChoiceField(["CASH", "UPI", "CARD"])
    amount = s.DecimalField(max_digits=10, decimal_places=2, min_value=Decimal("0.01"))
    idem_key = s.CharField(max_length=64)

class TableIn(s.Serializer):
    label = s.CharField(max_length=20)
    floor = s.CharField(max_length=40, required=False, allow_blank=True)

class MenuIn(s.Serializer):
    station = s.ChoiceField(["KITCHEN", "BAR", "DESSERT"], required=False)
    category = s.CharField(max_length=60)
    name = s.CharField(max_length=120)
    price = s.DecimalField(max_digits=10, decimal_places=2, min_value=Decimal("0.01"))

def valid(cls, request):
    x = cls(data=request.data)
    x.is_valid(raise_exception=True)
    return x.validated_data

def run(fn):
    try:
        return Response(fn())
    except sv.Rule as e:
        return Response({"detail": str(e)}, status=409)
    except (Order.DoesNotExist, Session.DoesNotExist, Payment.DoesNotExist, Line.DoesNotExist):
        return Response({"detail": "Not found."}, status=404)

def data(o, station=None):  # no prices: kitchen sees this
    return {"id": o.id, "status": o.status, "source": o.source, "table": o.session.table.label,
            "waiter": o.waiter_id, "created_at": o.created_at, "escalated": bool(o.escalated_at),
            "lines": [{"id": l.id, "status": l.status, "name": l.name, "qty": l.qty, "note": l.note} for l in o.lines.all() if not station or l.station == station]}

def staff(user, outlet_id, *roles):
    outlet = get_object_or_404(outlets_for(user), pk=outlet_id)
    if not user.memberships.filter(tenant=outlet.tenant, is_active=True, role__in=roles).exists():
        raise PermissionDenied()
    return outlet

class PublicThrottle(AnonRateThrottle):
    rate = "60/min"

@api_view(["GET", "POST"])
@authentication_classes([])
@permission_classes([AllowAny])
@throttle_classes([PublicThrottle])
def public(request, token):
    t = get_object_or_404(Table, qr_token=token, outlet__tenant__status="ACTIVE", active=True)
    if request.method == "GET":
        items = MenuItem.objects.filter(outlet=t.outlet, available=True).prefetch_related("options")
        return Response({"restaurant": t.outlet.tenant.name, "banner": t.outlet.banner.url if t.outlet.banner else None,
            "outlet": t.outlet.name, "table": t.label, "menu": [
            {"id": m.id, "category": m.category, "name": m.name, "price": float(m.price), "image": m.image.url if m.image else None, "options": [
                {"id": o.id, "kind": o.kind, "name": o.name, "price": float(o.price)}
                for o in m.options.all() if o.active]} for m in items]})
    d = valid(OrderIn, request)
    def go():
        o = sv.place(t, d["items"], d["idem_key"], d.get("session_key", ""))
        # never hand the owner's key to another phone that merely knows the QR link
        if o.guest:
            key = o.guest.key
        elif d.get("session_key") == o.session.key or not o.session.orders.filter(pk__lt=o.pk).exists():
            key = o.session.key
        else:
            key = None
        return {**data(o), **({"session_key": key} if key else {})}
    return run(go)

@api_view(["GET"])
def orders(request, outlet_id):
    o = staff(request.user, outlet_id, "OWNER", "MANAGER", "WAITER", "KITCHEN", "CASHIER")
    sv.escalate(o)  # checked on each poll; no Celery worker needed yet
    qs = Order.objects.filter(session__table__outlet=o, session__closed_at=None)\
        .select_related("session__table").prefetch_related("lines").order_by("created_at")
    station = request.query_params.get("station")
    if station:
        if not has_feature(o, "multi_station"):
            raise PermissionDenied("Kitchen stations need the Pro plan.")
        qs = qs.filter(lines__station=station).distinct()
    return Response([data(x, station) for x in qs])

ROLES = {"claim": ["WAITER"], "approve": ["WAITER"], "advance": ["KITCHEN", "WAITER"], "cancel": ["WAITER", "MANAGER", "OWNER"]}

@api_view(["POST"])
def action(request, outlet_id, order_id, name):
    outlet = staff(request.user, outlet_id, *ROLES.get(name, []))
    roles = set(request.user.memberships.filter(tenant=outlet.tenant, is_active=True).values_list("role", flat=True))
    if name == "advance" and "KITCHEN" not in roles and not Order.objects.filter(
            pk=order_id, session__table__outlet=outlet, status="READY").exists():
        raise PermissionDenied("Waiters can only mark ready orders as served.")
    return run(lambda: data(sv.act(order_id, outlet, request.user, name)))

@api_view(["POST"])
def direct(request, outlet_id, table_id):
    outlet = staff(request.user, outlet_id, "WAITER", "OWNER", "MANAGER")
    t = get_object_or_404(Table, pk=table_id, outlet=outlet, active=True)
    d = valid(OrderIn, request)
    return run(lambda: data(sv.place(t, d["items"], d["idem_key"], waiter=request.user)))

@api_view(["GET", "POST"])
def bill(request, outlet_id, table_id):
    outlet = staff(request.user, outlet_id, "CASHIER", "OWNER", "MANAGER")
    t = get_object_or_404(Table, pk=table_id, outlet=outlet)
    if request.method == "GET":
        session = get_object_or_404(Session, table=t, closed_at=None)
        return Response(sv.totals(session))
    d = valid(PayIn, request)
    return run(lambda: sv.pay(t, d["session"], request.user, d["method"], d["amount"], d["idem_key"]))

@api_view(["GET", "POST"])
def tables(request, outlet_id):
    manage = ("OWNER", "MANAGER")
    o = staff(request.user, outlet_id, *(manage if request.method == "POST" else manage + ("WAITER", "CASHIER")))
    if request.method == "POST":
        d = valid(TableIn, request)
        label = d["label"]
        with transaction.atomic():
            Outlet.objects.select_for_update().get(pk=o.pk)  # two requests cannot both take the last slot
            old = Table.objects.filter(outlet=o, label=label).first()
            if not old or not old.active:
                if not within_limit(o, "max_tables", Table.objects.filter(outlet=o, active=True).count()):
                    raise PermissionDenied("Table limit reached or no active subscription.")
                Table.objects.update_or_create(outlet=o, label=label, defaults={**d, "active": True})
    fields = ["id", "label", "floor"]
    if request.user.memberships.filter(tenant=o.tenant, is_active=True, role__in=manage).exists():
        fields.append("qr_token")
    asking = set(Session.objects.filter(table__outlet=o, closed_at=None, bill_requested_at__isnull=False).values_list("table_id", flat=True))
    return Response([{**t, "bill_requested": t["id"] in asking} for t in Table.objects.filter(outlet=o, active=True).values(*fields)])

@api_view(["GET", "POST"])
def menu(request, outlet_id):
    o = staff(request.user, outlet_id, *(("OWNER", "MANAGER") if request.method == "POST" else ("OWNER", "MANAGER", "WAITER")))
    if request.method == "POST":
        MenuItem.objects.create(outlet=o, **valid(MenuIn, request))
    return Response([{**row, "options": [{"id": x.id, "kind": x.kind, "name": x.name, "price": float(x.price)}
        for x in ItemOption.objects.filter(item_id=row["id"], active=True)]} for row in MenuItem.objects.filter(outlet=o).values()])

@api_view(["GET"])
def report(request, outlet_id):
    return Response(dashboard(staff(request.user, outlet_id, "OWNER", "MANAGER")))

class EditIn(s.Serializer):
    items = Item(many=True, allow_empty=False)

@api_view(["POST"])
def edit_items(request, outlet_id, order_id):
    o = staff(request.user, outlet_id, "WAITER")
    d = valid(EditIn, request)
    return run(lambda: data(sv.edit_order(order_id, o, request.user, d["items"])))

class AssignIn(s.Serializer):
    member = s.IntegerField()

@api_view(["POST"])
def assign(request, outlet_id, order_id):
    o = staff(request.user, outlet_id, "OWNER", "MANAGER")
    m = get_object_or_404(Membership, pk=valid(AssignIn, request)["member"], outlets=o, role="WAITER", is_active=True)
    return run(lambda: data(sv.assign(order_id, o, request.user, m.user)))

class RefundIn(s.Serializer):
    amount = s.DecimalField(max_digits=10, decimal_places=2, min_value=Decimal("0.01"))
    reason = s.CharField(max_length=200)
    idem_key = s.CharField(max_length=64)

@api_view(["GET"])
def payments(request, outlet_id):
    o = staff(request.user, outlet_id, "CASHIER", "OWNER", "MANAGER")
    qs = Payment.objects.filter(session__table__outlet=o).select_related("session__table")\
        .prefetch_related("refunds").order_by("-pk")[:200]
    return Response([{"id": p.pk, "table": p.session.table.label, "method": p.method, "amount": str(p.amount),
        "refunded": str(sum((r.amount for r in p.refunds.all()), Decimal(0))), "at": p.created_at} for p in qs])

@api_view(["POST"])
def refund(request, outlet_id, payment_id):
    o = staff(request.user, outlet_id, "OWNER", "MANAGER")
    d = valid(RefundIn, request)
    return run(lambda: sv.refund(payment_id, o, request.user, d["amount"], d["reason"], d["idem_key"]))

@api_view(["POST"])
def line_advance(request, outlet_id, order_id, line_id):
    o = staff(request.user, outlet_id, "KITCHEN")
    return run(lambda: data(sv.advance_line(order_id, line_id, o)))
