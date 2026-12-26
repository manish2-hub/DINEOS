from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from apps.accounts.models import User
from apps.tenants.models import Outlet, Membership

class Command(BaseCommand):
    help = "Development-only waiter, kitchen and cashier logins"

    def handle(self, *args, **options):
        if not settings.DEBUG:
            raise CommandError("Only with DJANGO_DEBUG=1")
        outlet = Outlet.objects.get(tenant__slug="demo", name="Demo Outlet")
        for role in ("WAITER", "KITCHEN", "CASHIER"):
            email = f"{role.lower()}@demo.local"
            user = User.objects.filter(email=email).first() or User.objects.create_user(email, "demo12345")
            m, _ = Membership.objects.get_or_create(user=user, tenant=outlet.tenant, defaults={"role": role})
            m.outlets.add(outlet)
        self.stdout.write("Staff ready")
