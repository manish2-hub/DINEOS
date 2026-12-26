from django.db import models
from apps.tenants.models import Outlet

class Plan(models.Model):
    code = models.SlugField(unique=True)
    monthly_price = models.DecimalField(max_digits=10, decimal_places=2)
    yearly_price = models.DecimalField(max_digits=10, decimal_places=2)
    features = models.JSONField(default=dict)  # flags and limits; null limit = unlimited

class Subscription(models.Model):
    outlet = models.ForeignKey(Outlet, on_delete=models.PROTECT, related_name="subscriptions")
    plan = models.ForeignKey(Plan, on_delete=models.PROTECT)
    starts_at = models.DateTimeField()
    ends_at = models.DateTimeField()
    suspended = models.BooleanField(default=False)
    billing_cycle = models.CharField(max_length=7, default="monthly")
