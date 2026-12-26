import secrets
from django.conf import settings
from django.db import models
from django.db.models import Q
from apps.tenants.models import Outlet

def new_token():
    return secrets.token_urlsafe(24)

class Table(models.Model):
    outlet = models.ForeignKey(Outlet, on_delete=models.PROTECT)
    label = models.CharField(max_length=20)
    floor = models.CharField(max_length=40, blank=True)
    active = models.BooleanField(default=True)
    qr_token = models.CharField(max_length=64, unique=True, default=new_token)
    class Meta:
        constraints = [models.UniqueConstraint(fields=["outlet", "label"], name="uniq_table")]

class MenuItem(models.Model):
    outlet = models.ForeignKey(Outlet, on_delete=models.PROTECT)
    category = models.CharField(max_length=60)
    name = models.CharField(max_length=120)
    price = models.DecimalField(max_digits=10, decimal_places=2)
    available = models.BooleanField(default=True)
    image = models.ImageField(upload_to="menu/", blank=True)
    station = models.CharField(max_length=10, default="KITCHEN")

class Session(models.Model):
    table = models.ForeignKey(Table, on_delete=models.PROTECT)
    key = models.CharField(max_length=64, unique=True, default=new_token)
    verified = models.BooleanField(default=False)
    closed_at = models.DateTimeField(null=True)
    discount = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    bill_requested_at = models.DateTimeField(null=True)
    round_off = models.BooleanField(default=False)  # fixed when the session opens
    customer_name = models.CharField(max_length=80, blank=True)
    customer_phone = models.CharField(max_length=15, blank=True)
    customer_gstin = models.CharField(max_length=15, blank=True)
    tax_percent = models.DecimalField(max_digits=4, decimal_places=2, default=0)  # fixed when the session opens
    class Meta:
        constraints = [models.UniqueConstraint(fields=["table"], condition=Q(closed_at=None), name="one_open_session")]

class Guest(models.Model):
    """Another phone at an occupied table. Its key can follow orders but never skips waiter approval."""
    session = models.ForeignKey(Session, on_delete=models.CASCADE, related_name="guests")
    key = models.CharField(max_length=64, unique=True, default=new_token)

class Order(models.Model):
    session = models.ForeignKey(Session, on_delete=models.PROTECT, related_name="orders")
    status = models.CharField(max_length=20, default="PENDING_APPROVAL")
    source = models.CharField(max_length=10)
    waiter = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.PROTECT)
    idem_key = models.CharField(max_length=64)
    escalated_at = models.DateTimeField(null=True)
    guest = models.ForeignKey(Guest, null=True, on_delete=models.SET_NULL)
    created_at = models.DateTimeField(auto_now_add=True)
    class Meta:
        constraints = [models.UniqueConstraint(fields=["session", "idem_key"], name="uniq_order_key")]

class Line(models.Model):
    order = models.ForeignKey(Order, on_delete=models.CASCADE, related_name="lines")
    item = models.ForeignKey(MenuItem, null=True, on_delete=models.SET_NULL)
    station = models.CharField(max_length=10, default="KITCHEN")
    status = models.CharField(max_length=10, default="NEW")
    name = models.CharField(max_length=250)
    price = models.DecimalField(max_digits=10, decimal_places=2)
    qty = models.PositiveIntegerField()
    note = models.CharField(max_length=200, blank=True)

class Payment(models.Model):
    session = models.ForeignKey(Session, on_delete=models.PROTECT, related_name="payments")
    method = models.CharField(max_length=4)
    amount = models.DecimalField(max_digits=10, decimal_places=2)
    idem_key = models.CharField(max_length=64)
    recorded_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    created_at = models.DateTimeField(auto_now_add=True)
    class Meta:
        constraints = [models.UniqueConstraint(fields=["session", "idem_key"], name="uniq_pay_key")]

class ItemOption(models.Model):
    item = models.ForeignKey(MenuItem, on_delete=models.CASCADE, related_name="options")
    kind = models.CharField(max_length=7)  # VARIANT (pick one) or ADDON
    name = models.CharField(max_length=60)
    price = models.DecimalField(max_digits=10, decimal_places=2, default=0)  # added to the item price
    active = models.BooleanField(default=True)

class Refund(models.Model):
    payment = models.ForeignKey(Payment, on_delete=models.PROTECT, related_name="refunds")
    amount = models.DecimalField(max_digits=10, decimal_places=2)
    reason = models.CharField(max_length=200)
    idem_key = models.CharField(max_length=64)
    recorded_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["payment", "idem_key"], name="uniq_refund_key")]
