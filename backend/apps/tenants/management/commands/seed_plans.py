from django.core.management.base import BaseCommand
from apps.subscriptions.models import Plan

STARTER = {"max_tables": 10, "max_waiters": 2}
GROWTH = {"max_tables": 30, "max_waiters": None, "repeat_to_kds": True, "escalation": True, "split_bill": True, "gst_billing": True}
PLANS = {"starter": (999, 9990, STARTER), "growth": (1999, 19990, GROWTH),
         "pro": (3499, 34990, {**GROWTH, "max_tables": None, "multi_station": True, "inventory": True, "multi_outlet": True, "whatsapp": True})}

class Command(BaseCommand):
    help = "Create or update the three DineOS plans"

    def handle(self, *args, **options):
        for code, (monthly, yearly, features) in PLANS.items():
            plan, _ = Plan.objects.get_or_create(code=code, defaults={
                "monthly_price": monthly, "yearly_price": yearly, "features": features})
            plan.features = {**features, **plan.features}  # add new flags, keep Super Admin edits
            plan.save(update_fields=["features"])
        self.stdout.write("Plans ready")
