from datetime import datetime, time, timedelta
from zoneinfo import ZoneInfo
from django.db.models import Count, F, Sum
from django.utils import timezone
from .models import Table, Session, Order, Line, Payment, Refund

def dashboard(outlet):
    tz = ZoneInfo(outlet.timezone)
    today = timezone.now().astimezone(tz).date()
    start = lambda d: datetime.combine(d, time.min, tz)
    paid = Payment.objects.filter(session__table__outlet=outlet)
    back = Refund.objects.filter(payment__session__table__outlet=outlet)
    orders = Order.objects.filter(session__table__outlet=outlet, created_at__gte=start(today))
    top = Line.objects.filter(order__in=orders.exclude(status__in=["CANCELLED", "PENDING_APPROVAL"]))\
        .values("name").annotate(sold=Sum("qty"), value=Sum(F("qty") * F("price"))).order_by("-sold", "name")[:5]
    week = []
    for n in range(6, -1, -1):
        d = today - timedelta(days=n)
        total = paid.filter(created_at__gte=start(d), created_at__lt=start(d + timedelta(days=1))).aggregate(t=Sum("amount"))["t"]
        returned = back.filter(created_at__gte=start(d), created_at__lt=start(d + timedelta(days=1))).aggregate(t=Sum("amount"))["t"]
        week.append({"date": d.isoformat(), "total": float((total or 0) - (returned or 0))})
    methods = {r["method"]: r["total"] for r in paid.filter(created_at__gte=start(today)).values("method").annotate(total=Sum("amount"))}
    for r in back.filter(created_at__gte=start(today)).values("payment__method").annotate(total=Sum("amount")):
        methods[r["payment__method"]] = methods.get(r["payment__method"], 0) - r["total"]
    return {
        "collected_today": week[-1]["total"],
        "orders_today": orders.exclude(status="CANCELLED").count(),
        "tables": Table.objects.filter(outlet=outlet, active=True).count(),
        "open_tables": Session.objects.filter(table__outlet=outlet, closed_at=None).count(),
        "status": list(orders.values("status").annotate(n=Count("id")).order_by("status")),
        "methods": [{"method": k, "total": float(v)} for k, v in sorted(methods.items())],
        "top": [{"name": r["name"], "qty": r["sold"], "value": float(r["value"])} for r in top],
        "week": week,
    }
