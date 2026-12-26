from datetime import timedelta
from threading import Thread
from django.db import connection
from django.test import TransactionTestCase
from django.utils import timezone
from apps.subscriptions.models import Plan, Subscription
from apps.accounts.models import User
from apps.tenants.models import Tenant, Outlet
from . import services as sv
from .models import Table, MenuItem

class FlowTests(TransactionTestCase):
    def setUp(self):
        o = Outlet.objects.create(tenant=Tenant.objects.create(name="A", slug="a", status="ACTIVE"), name="A1")
        self.outlet, self.table = o, Table.objects.create(outlet=o, label="1")
        item = MenuItem.objects.create(outlet=o, category="Tea", name="Chai", price=20)
        self.items = [{"id": item.id, "qty": 2}]
        self.w = [User.objects.create_user(f"w{i}@x.com", "pw") for i in (1, 2)]

    def test_concurrent_claim_has_one_winner(self):
        order = sv.place(self.table, self.items, "a")
        results = []
        def claim(user):
            try:
                sv.act(order.id, self.outlet, user, "claim")
                results.append("won")
            except sv.Rule:
                results.append("lost")
            finally:
                connection.close()
        threads = [Thread(target=claim, args=(u,)) for u in self.w]
        [t.start() for t in threads]
        [t.join() for t in threads]
        self.assertEqual(sorted(results), ["lost", "won"])

    def test_order_to_payment_closes_session(self):
        order = sv.place(self.table, self.items, "a")
        key, sid = order.session.key, order.session_id
        for name in ("claim", "approve", "advance", "advance", "advance"):
            sv.act(order.id, self.outlet, self.w[0], name)
        result = sv.pay(self.table, sid, self.w[0], "UPI", 40, "p1")
        self.assertEqual(result["due"], 0)
        self.assertEqual(sv.pay(self.table, sid, self.w[0], "UPI", 40, "p1")["paid"], 40)
        with self.assertRaises(sv.Rule):
            sv.place(self.table, self.items, "b", key)

    def _growth(self):
        plan = Plan.objects.create(code="g", monthly_price=1999, yearly_price=19990, features={"repeat_to_kds": True})
        Subscription.objects.create(outlet=self.outlet, plan=plan, starts_at=timezone.now() - timedelta(days=1),
            ends_at=timezone.now() + timedelta(days=1))

    def test_repeat_goes_direct_only_with_session_key(self):
        self._growth()
        first = sv.place(self.table, self.items, "a")
        for name in ("claim", "approve"):
            sv.act(first.id, self.outlet, self.w[0], name)
        stranger = sv.place(self.table, self.items, "b")
        self.assertEqual(stranger.status, "PENDING_APPROVAL")
        self.assertEqual(sv.place(self.table, self.items, "c", first.session.key).status, "NEW")
        res = self.client.post(f"/api/v1/public/{self.table.qr_token}/",
            {"items": self.items, "idem_key": "d"}, content_type="application/json")
        self.assertNotEqual(res.json()["session_key"], first.session.key)

    def test_approving_a_later_order_does_not_verify(self):
        sv.place(self.table, self.items, "a")
        second = sv.place(self.table, self.items, "b")
        for name in ("claim", "approve"):
            sv.act(second.id, self.outlet, self.w[0], name)
        second.session.refresh_from_db()
        self.assertFalse(second.session.verified)

    def test_cancelling_only_order_frees_table(self):
        order = sv.place(self.table, self.items, "a")
        sv.act(order.id, self.outlet, self.w[0], "cancel")
        self.assertNotEqual(sv.place(self.table, self.items, "b").session_id, order.session_id)


    def _owner(self):
        from apps.tenants.models import Membership
        from rest_framework.test import APIClient
        Membership.objects.create(user=self.w[0], tenant=self.outlet.tenant, role="OWNER")
        client = APIClient()
        client.force_authenticate(self.w[0])
        return client, f"/api/v1/outlets/{self.outlet.id}/"

    def test_table_limit_is_enforced(self):
        client, url = self._owner()
        self.assertEqual(client.post(url + "tables/", {"label": "2"}).status_code, 403)
        plan = Plan.objects.create(code="s", monthly_price=999, yearly_price=9990, features={"max_tables": 2})
        Subscription.objects.create(outlet=self.outlet, plan=plan, starts_at=timezone.now() - timedelta(days=1),
            ends_at=timezone.now() + timedelta(days=1))
        self.assertEqual(client.post(url + "tables/", {"label": "2"}).status_code, 200)
        self.assertEqual(client.post(url + "tables/", {"label": "3"}).status_code, 403)

    def test_dashboard_totals(self):
        client, url = self._owner()
        order = sv.place(self.table, self.items, "a")
        for name in ("claim", "approve", "advance", "advance", "advance"):
            sv.act(order.id, self.outlet, self.w[0], name)
        sv.pay(self.table, order.session_id, self.w[0], "CASH", 40, "p")
        data = client.get(url + "dashboard/").json()
        self.assertEqual((data["collected_today"], data["orders_today"], data["top"][0]["qty"]), (40.0, 1, 2))
