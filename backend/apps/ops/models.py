from django.conf import settings
from django.db import models

class AuditLog(models.Model):
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL)
    tenant = models.ForeignKey("tenants.Tenant", null=True, on_delete=models.SET_NULL)
    action = models.CharField(max_length=40)
    detail = models.JSONField(default=dict)
    created_at = models.DateTimeField(auto_now_add=True)

class Invoice(models.Model):
    outlet = models.ForeignKey("tenants.Outlet", on_delete=models.PROTECT)
    session = models.OneToOneField("dining.Session", on_delete=models.PROTECT, related_name="invoice")
    number = models.CharField(max_length=24)
    data = models.JSONField()  # frozen copy: later menu or tax edits never change it
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["outlet", "number"], name="uniq_invoice_no")]

def audit(user, action, tenant=None, **detail):
    AuditLog.objects.create(actor=user, tenant=tenant, action=action, detail=detail)

class StockItem(models.Model):
    outlet = models.ForeignKey("tenants.Outlet", on_delete=models.PROTECT)
    name = models.CharField(max_length=80)
    unit = models.CharField(max_length=12)
    quantity = models.DecimalField(max_digits=12, decimal_places=3, default=0)
    reserved = models.DecimalField(max_digits=12, decimal_places=3, default=0)
    reorder_level = models.DecimalField(max_digits=12, decimal_places=3, default=0)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["outlet", "name"], name="uniq_stock_name")]

class Recipe(models.Model):
    menu_item = models.ForeignKey("dining.MenuItem", on_delete=models.CASCADE)
    stock = models.ForeignKey(StockItem, on_delete=models.CASCADE)
    qty = models.DecimalField(max_digits=12, decimal_places=3)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["menu_item", "stock"], name="uniq_recipe")]

class StockMovement(models.Model):
    stock = models.ForeignKey(StockItem, on_delete=models.CASCADE, related_name="movements")
    order = models.ForeignKey("dining.Order", null=True, on_delete=models.PROTECT)
    kind = models.CharField(max_length=8)  # ADJUST, RESERVE, CONSUME, RELEASE
    qty = models.DecimalField(max_digits=12, decimal_places=3)
    created_at = models.DateTimeField(auto_now_add=True)

class SiteMedia(models.Model):  # platform-wide artwork, e.g. the login photo
    key = models.SlugField(unique=True)
    image = models.ImageField(upload_to="site/")

class CreditNote(models.Model):
    outlet = models.ForeignKey("tenants.Outlet", on_delete=models.PROTECT)
    invoice = models.ForeignKey(Invoice, on_delete=models.PROTECT, related_name="credit_notes")
    refund = models.OneToOneField("dining.Refund", on_delete=models.PROTECT)
    number = models.CharField(max_length=24)
    data = models.JSONField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["outlet", "number"], name="uniq_credit_no")]

class Integration(models.Model):
    outlet = models.ForeignKey("tenants.Outlet", null=True, on_delete=models.CASCADE)  # null = whole platform
    kind = models.CharField(max_length=12)
    config = models.JSONField(default=dict)
    secret = models.TextField(blank=True)  # encrypted
    enabled = models.BooleanField(default=True)
    last_status = models.CharField(max_length=8, blank=True)
    last_error = models.CharField(max_length=200, blank=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["outlet", "kind"], name="uniq_integration", nulls_distinct=False)]

class Lead(models.Model):
    """A demo request from the public website."""
    name = models.CharField(max_length=80)
    restaurant = models.CharField(max_length=120)
    city = models.CharField(max_length=80)
    phone = models.CharField(max_length=20)
    message = models.CharField(max_length=1000, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
