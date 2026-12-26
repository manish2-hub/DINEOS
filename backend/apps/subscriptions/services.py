from datetime import timedelta
from django.utils import timezone

GRACE = timedelta(days=7)

def active_plan(outlet):
    now = timezone.now()
    sub = outlet.subscriptions.filter(suspended=False, starts_at__lte=now, ends_at__gt=now - GRACE)\
        .select_related("plan").order_by("-starts_at").first()
    return sub.plan if sub else None

def has_feature(outlet, key):
    plan = active_plan(outlet)
    return bool(plan and plan.features.get(key))

def within_limit(outlet, key, current_count):
    """True if one more may be created. Missing key or no plan = denied."""
    plan = active_plan(outlet)
    if not plan or key not in plan.features:
        return False
    limit = plan.features[key]
    return limit is None or current_count < limit
