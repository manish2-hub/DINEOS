from django.conf import settings
from django.db import models

class Tenant(models.Model):
    name = models.CharField(max_length=120)
    slug = models.SlugField(unique=True)
    status = models.CharField(max_length=12, default="PENDING",
        choices=[(s, s) for s in ("PENDING", "ACTIVE", "SUSPENDED")])

class Outlet(models.Model):
    tenant = models.ForeignKey(Tenant, on_delete=models.PROTECT, related_name="outlets")
    name = models.CharField(max_length=120)
    timezone = models.CharField(max_length=64, default="Asia/Kolkata")
    address = models.CharField(max_length=250, blank=True)
    banner = models.ImageField(upload_to="banners/", blank=True)
    phone = models.CharField(max_length=15, blank=True)
    round_off = models.BooleanField(default=False)
    upi_id = models.CharField(max_length=60, blank=True)
    alert_phone = models.CharField(max_length=15, blank=True)  # WhatsApp number with country code
    gstin = models.CharField(max_length=15, blank=True)
    gst_percent = models.DecimalField(max_digits=4, decimal_places=2, default=5)

class Membership(models.Model):
    ROLES = [(r, r) for r in ("OWNER", "MANAGER", "WAITER", "KITCHEN", "CASHIER")]
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="memberships")
    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE)
    role = models.CharField(max_length=10, choices=ROLES)
    outlets = models.ManyToManyField(Outlet, blank=True)  # ignored for OWNER
    is_active = models.BooleanField(default=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["user", "tenant"], name="uniq_user_tenant")]
