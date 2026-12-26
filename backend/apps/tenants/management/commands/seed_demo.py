from datetime import timedelta
from django.conf import settings
from django.core.management import call_command
from django.utils import timezone
from apps.subscriptions.models import Plan, Subscription
from apps.subscriptions.services import active_plan
from django.core.management.base import BaseCommand, CommandError
from apps.accounts.models import User
from apps.tenants.models import Tenant, Outlet, Membership

class Command(BaseCommand):
    help = "Development-only demo owner: owner@demo.local / demo12345"

    def handle(self, *args, **options):
        if not settings.DEBUG:
            raise CommandError("seed_demo runs only with DJANGO_DEBUG=1")
        tenant, _ = Tenant.objects.get_or_create(slug="demo", defaults={"name": "Demo Cafe", "status": "ACTIVE"})
        outlet, _ = Outlet.objects.get_or_create(tenant=tenant, name="Demo Outlet")
        call_command("seed_plans")
        if not active_plan(outlet):
            now = timezone.now()
            Subscription.objects.create(outlet=outlet, plan=Plan.objects.get(code="growth"),
                starts_at=now, ends_at=now + timedelta(days=365))
        user = User.objects.filter(email="owner@demo.local").first() or User.objects.create_user("owner@demo.local", "demo12345")
        Membership.objects.get_or_create(user=user, tenant=tenant, defaults={"role": "OWNER"})
        self.stdout.write("Demo data ready")
