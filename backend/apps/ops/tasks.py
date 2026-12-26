from celery import shared_task
from apps.dining.services import escalate
from apps.tenants.models import Outlet
from .realtime import notify

@shared_task
def escalate_all():
    for outlet in Outlet.objects.filter(tenant__status="ACTIVE"):
        if escalate(outlet):
            notify(outlet.pk)
