from django.db.models import F
from apps.subscriptions.services import has_feature
from .models import Recipe, StockItem, StockMovement

def sync_stock(order, outlet):
    """Reserve on approval, deduct on serving, release on cancel. Call inside the order's transaction."""
    done = StockMovement.objects.filter(order=order)
    if order.status == "NEW" and has_feature(outlet, "inventory") and not done.exists():
        need = {}
        for line in order.lines.all():
            for r in Recipe.objects.filter(menu_item_id=line.item_id, stock__outlet=outlet):
                need[r.stock_id] = need.get(r.stock_id, 0) + r.qty * line.qty
        for pk, qty in sorted(need.items()):  # fixed lock order avoids deadlocks
            StockItem.objects.filter(pk=pk).update(reserved=F("reserved") + qty)
            StockMovement.objects.create(stock_id=pk, order=order, kind="RESERVE", qty=qty)
    elif order.status in ("SERVED", "CANCELLED") and not done.exclude(kind="RESERVE").exists():
        kind = "CONSUME" if order.status == "SERVED" else "RELEASE"
        for m in done.order_by("stock_id"):  # what was reserved, even if the recipe changed since
            change = {"reserved": F("reserved") - m.qty}
            if kind == "CONSUME":
                change["quantity"] = F("quantity") - m.qty
            StockItem.objects.filter(pk=m.stock_id).update(**change)
            StockMovement.objects.create(stock_id=m.stock_id, order=order, kind=kind, qty=m.qty)
