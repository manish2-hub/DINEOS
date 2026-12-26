from django.db.models import Q
from .models import Outlet

def outlets_for(user):
    """Only way views should fetch outlets: deny by default."""
    live = Q(tenant__status="ACTIVE")
    mine = user.memberships.filter(is_active=True)
    owner_of = mine.filter(role="OWNER").values("tenant_id")
    assigned = mine.values("outlets__id")
    staff_tenants = mine.values("tenant_id")
    return Outlet.objects.filter(
        live, Q(tenant_id__in=owner_of) | Q(id__in=assigned, tenant_id__in=staff_tenants))
