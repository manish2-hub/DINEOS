from datetime import timedelta
from django.test import TestCase, TransactionTestCase
from django.utils import timezone
from rest_framework.test import APIClient
from apps.accounts.models import User
from apps.dining import services as sv
from apps.dining.models import Table, MenuItem, Order
from apps.ops.models import Invoice
from apps.subscriptions.models import Plan, Subscription
from apps.tenants.models import Tenant, Outlet, Membership

class OpsTests(TestCase):
    def setUp(self):
        tenant = Tenant.objects.create(name="A", slug="a", status="ACTIVE")
        self.outlet = Outlet.objects.create(tenant=tenant, name="Main", gstin="27ABCDE1234F1Z5")
        self.owner = User.objects.create_user("o@a.in", "x")
        Membership.objects.create(user=self.owner, tenant=tenant, role="OWNER")
        plan = Plan.objects.create(code="g", monthly_price=1999, yearly_price=19990,
            features={"max_waiters": 1, "gst_billing": True, "escalation": True})
        self.sub = Subscription.objects.create(outlet=self.outlet, plan=plan,
            starts_at=timezone.now() - timedelta(days=40), ends_at=timezone.now() + timedelta(days=1))
        self.table = Table.objects.create(outlet=self.outlet, label="1")
        self.item = MenuItem.objects.create(outlet=self.outlet, category="c", name="Chai", price=100)
        self.api = APIClient()
        self.api.force_authenticate(self.owner)
        self.url = f"/api/v1/outlets/{self.outlet.pk}/"

    def place(self, key="a"):
        return sv.place(self.table, [{"id": self.item.pk, "qty": 1}], key)

    def test_waiter_limit_and_grace_period(self):
        self.sub.ends_at = timezone.now() - timedelta(days=6)
        self.sub.save()
        body = {"password": "Str0ng-pass-9", "role": "WAITER"}
        self.assertEqual(self.api.post(self.url + "staff/", {**body, "email": "w1@a.in"}).status_code, 200)
        self.assertEqual(self.api.post(self.url + "staff/", {**body, "email": "w2@a.in"}).status_code, 403)
        self.assertFalse(User.objects.filter(email="w2@a.in").exists())

    def test_gst_invoice_is_frozen(self):
        order = self.place()
        for name in ("claim", "approve", "advance", "advance", "advance"):
            sv.act(order.pk, self.outlet, self.owner, name)
        result = sv.pay(self.table, order.session_id, self.owner, "UPI", 105, "p")
        self.assertEqual(result["due"], 0)
        self.outlet.gst_percent = 18
        self.outlet.save()
        invoice = Invoice.objects.get()
        self.assertEqual((invoice.data["cgst"], invoice.data["total"]), ("2.50", "105.00"))

    def test_escalates_once(self):
        order = self.place()
        Order.objects.filter(pk=order.pk).update(created_at=timezone.now() - timedelta(seconds=91))
        self.assertEqual((sv.escalate(self.outlet), sv.escalate(self.outlet)), (1, 0))

    def test_customer_status_needs_session_key(self):
        order = self.place()
        url = f"/api/v1/public/{self.table.qr_token}/status/"
        self.assertEqual(APIClient().get(url).status_code, 404)
        self.assertEqual(APIClient().get(url, HTTP_X_SESSION_KEY=order.session.key).status_code, 200)

    def test_other_tenant_and_platform_are_blocked(self):
        other = User.objects.create_user("o@b.in", "x")
        Membership.objects.create(user=other, tenant=Tenant.objects.create(name="B", slug="b", status="ACTIVE"), role="OWNER")
        self.api.force_authenticate(other)
        for path in ("staff/", "settings/", "invoices/", "reports/sales/"):
            self.assertEqual(self.api.get(self.url + path).status_code, 404, path)
        self.assertEqual(self.api.get("/api/v1/platform/stats/").status_code, 403)

    def test_options_discount_and_stock(self):
        from apps.dining.models import ItemOption
        from apps.ops.models import StockItem, Recipe
        plan = self.sub.plan
        plan.features["inventory"] = True
        plan.save()
        milk = StockItem.objects.create(outlet=self.outlet, name="Milk", unit="L", quantity=10)
        Recipe.objects.create(menu_item=self.item, stock=milk, qty=1)
        large = ItemOption.objects.create(item=self.item, kind="VARIANT", name="Large", price=20)
        order = sv.place(self.table, [{"id": self.item.pk, "qty": 2, "options": [large.pk]}], "z")
        for name in ("claim", "approve"):
            sv.act(order.pk, self.outlet, self.owner, name)
        milk.refresh_from_db()
        self.assertEqual((milk.quantity, milk.reserved), (10, 2))
        for _ in range(3):
            sv.act(order.pk, self.outlet, self.owner, "advance")
        milk.refresh_from_db()
        self.assertEqual((milk.quantity, milk.reserved), (8, 0))
        result = sv.set_discount(self.table, self.owner, 40, "regular")
        self.assertEqual(str(result["total"]), "210.00")  # (240 - 40) + 5% GST

    def test_cancel_releases_stock(self):
        from apps.ops.models import StockItem, Recipe
        self.sub.plan.features["inventory"] = True
        self.sub.plan.save()
        milk = StockItem.objects.create(outlet=self.outlet, name="Milk", unit="L", quantity=5)
        Recipe.objects.create(menu_item=self.item, stock=milk, qty=1)
        order = self.place()
        for name in ("claim", "approve", "cancel"):
            sv.act(order.pk, self.outlet, self.owner, name)
        milk.refresh_from_db()
        self.assertEqual((milk.quantity, milk.reserved), (5, 0))

    def test_edit_refund_and_table_removal(self):
        order = self.place()
        sv.act(order.pk, self.outlet, self.owner, "claim")
        sv.edit_order(order.pk, self.outlet, self.owner, [{"id": self.item.pk, "qty": 3}])
        self.assertEqual(order.lines.get().qty, 3)
        self.assertEqual(self.api.delete(self.url + f"tables/{self.table.pk}/").status_code, 400)
        for name in ("approve", "advance", "advance", "advance"):
            sv.act(order.pk, self.outlet, self.owner, name)
        sv.pay(self.table, order.session_id, self.owner, "CASH", 100, "p")
        payment = order.session.payments.get()
        url = self.url + f"payments/{payment.pk}/refund/"
        body = {"amount": "100", "reason": "wrong entry", "idem_key": "r"}
        self.assertEqual(self.api.post(url, body).json()["due"], 315.0)
        self.assertEqual(self.api.post(url, body).json()["due"], 315.0)  # retry is harmless
        self.assertEqual(self.api.post(url, {**body, "idem_key": "r2"}).status_code, 409)

    def test_old_qr_dies_and_registration_is_pending(self):
        old = self.table.qr_token
        self.assertEqual(self.api.post(self.url + f"tables/{self.table.pk}/rotate-qr/").status_code, 200)
        self.assertEqual(APIClient().get(f"/api/v1/public/{old}/").status_code, 404)
        res = APIClient().post("/api/v1/register/", {"name": "New", "outlet": "One", "email": "n@n.in",
            "password": "Str0ng-pass-9"}, format="json")
        self.assertEqual((res.status_code, Tenant.objects.get(name="New").status), (201, "PENDING"))

    def test_second_phone_can_track_but_is_limited(self):
        first = self.place("one")
        url = f"/api/v1/public/{self.table.qr_token}/"
        body = {"items": [{"id": self.item.pk, "qty": 1}], "idem_key": "two"}
        key = APIClient().post(url, body, format="json").json()["session_key"]
        self.assertNotEqual(key, first.session.key)
        seen = APIClient().get(url + "status/", HTTP_X_SESSION_KEY=key).json()
        self.assertEqual(len(seen["orders"]), 1)
        self.assertEqual(APIClient().post(url + "request-bill/", {"session_key": key}).status_code, 403)

    def test_item_status_and_logout(self):
        order = self.place()
        for name in ("claim", "approve"):
            sv.act(order.pk, self.outlet, self.owner, name)
        line = order.lines.get()
        self.assertEqual(sv.advance_line(order.pk, line.pk, self.outlet).status, "PREPARING")
        self.assertEqual(sv.advance_line(order.pk, line.pk, self.outlet).status, "READY")
        self.owner.set_password("Str0ng-pass-9")
        self.owner.save()
        refresh = APIClient().post("/api/v1/auth/login/", {"email": "o@a.in", "password": "Str0ng-pass-9"}).json()["refresh"]
        self.assertEqual(APIClient().post("/api/v1/auth/logout/", {"refresh": refresh}).status_code, 204)
        self.assertEqual(APIClient().post("/api/v1/auth/refresh/", {"refresh": refresh}).status_code, 401)

    def test_credit_note_banner_and_login_photo(self):
        from apps.ops.models import CreditNote
        order = self.place()
        for name in ("claim", "approve", "advance", "advance", "advance"):
            sv.act(order.pk, self.outlet, self.owner, name)
        sv.pay(self.table, order.session_id, self.owner, "CASH", 105, "p")
        sv.refund(order.session.payments.get().pk, self.outlet, self.owner, 105, "returned", "r")
        note = CreditNote.objects.get()
        self.assertEqual((note.data["taxable"], note.data["cgst"], note.data["total"]), ("100.00", "2.50", "105.00"))
        self.assertEqual(self.api.post("/api/v1/platform/login-photo/").status_code, 403)
        self.assertEqual(APIClient().get("/api/v1/site/login-photo/").json(), {"image": None})
        self.assertEqual(self.api.get(self.url + "waiters/").json(), [])

    def test_whatsapp_is_off_without_credentials(self):
        from apps.ops import whatsapp
        self.assertFalse(whatsapp.configured())

    def test_bulk_entry_is_all_or_nothing(self):
        bad = {"rows": [{"category": "c", "name": "A", "price": "10"}, {"category": "c", "name": "B", "price": "x"}]}
        self.assertEqual(self.api.post(self.url + "menu/import/", bad, format="json").status_code, 400)
        self.assertFalse(MenuItem.objects.filter(name="A").exists())
        good = {"rows": [{"category": "c", "name": "chai", "price": "120"}, {"category": "c", "name": "B", "price": "20"}]}
        self.assertEqual(self.api.post(self.url + "menu/import/", good, format="json").json(), {"added": 1, "updated": 1})
        self.sub.plan.features["max_tables"] = 5
        self.sub.plan.save()
        self.assertEqual(self.api.post(self.url + "tables/bulk/", {"start": 1, "end": 9}).status_code, 403)
        self.assertEqual(self.api.post(self.url + "tables/bulk/", {"start": 1, "end": 5}).json(), {"added": 4})

    def test_excel_with_title_row_and_item_name(self):
        import io
        from django.core.files.uploadedfile import SimpleUploadedFile
        from openpyxl import Workbook
        book, buf = Workbook(), io.BytesIO()
        for row in (["My menu"], ["category", "item_name", "price", "station", "is_available"], ["c", "Lassi", 80, "Bar", False]):
            book.active.append(row)
        book.save(buf)
        res = self.api.post(self.url + "menu/import/", {"file": SimpleUploadedFile("m.xlsx", buf.getvalue())}, format="multipart")
        self.assertEqual(res.json(), {"added": 1, "updated": 0})
        self.assertFalse(MenuItem.objects.get(name="Lassi").available)

    def test_integration_secrets_stay_hidden_and_private_urls_are_refused(self):
        from apps.ops.models import Integration
        url = self.url + "integrations/razorpay/"
        self.assertEqual(self.api.post(url, {"key_id": "rzp_1", "key_secret": "topsecret"}).status_code, 200)
        self.assertNotIn("topsecret", self.api.get(self.url + "integrations/").content.decode())
        self.assertNotIn("topsecret", Integration.objects.get().secret)
        hook = self.url + "integrations/webhook/"
        for target in ("http://example.com/x", "https://10.0.0.5/x", "https://127.0.0.1/x"):
            self.assertEqual(self.api.post(hook, {"url": target}).status_code, 400, target)

    def test_round_off_and_customer_on_invoice(self):
        self.outlet.round_off = True
        self.outlet.save()
        self.item.price = 99
        self.item.save()
        order = self.place()
        for name in ("claim", "approve", "advance", "advance", "advance"):
            sv.act(order.pk, self.outlet, self.owner, name)
        self.assertEqual(self.api.post(self.url + f"tables/{self.table.pk}/customer/", {"customer_name": "Aman"}).status_code, 200)
        result = sv.pay(self.table, order.session_id, self.owner, "CASH", 104, "p")
        data = Invoice.objects.get().data
        self.assertEqual((result["due"], data["total"], data["round_off"], data["customer_name"]), (0, "104.00", "0.04", "Aman"))

    def test_razorpay_records_only_confirmed_payments(self):
        from unittest.mock import patch
        order = self.place()
        for name in ("claim", "approve", "advance", "advance", "advance"):
            sv.act(order.pk, self.outlet, self.owner, name)
        self.api.post(self.url + "integrations/razorpay/", {"key_id": "k", "key_secret": "s"})
        url = self.url + f"tables/{self.table.pk}/pay-link/check/"
        link = {"status": "created", "notes": {"session": str(order.session_id)}, "amount_paid": 0}
        with patch("apps.ops.integrations.razorpay", return_value=link):
            self.assertFalse(self.api.post(url, {"id": "plink_1"}).json()["paid"])
        link.update(status="paid", amount_paid=10500)
        with patch("apps.ops.integrations.razorpay", return_value=link):
            for _ in range(2):
                self.assertEqual(self.api.post(url, {"id": "plink_1"}).json()["paid"], True)
        self.assertEqual(order.session.payments.count(), 1)

class LiveTests(TransactionTestCase):
    def test_socket_pings_only_the_callers_outlet(self):
        from asgiref.sync import async_to_sync
        from channels.testing import WebsocketCommunicator
        from rest_framework_simplejwt.tokens import AccessToken
        from apps.ops.realtime import OutletConsumer, notify
        tenant = Tenant.objects.create(name="L", slug="l", status="ACTIVE")
        outlet = Outlet.objects.create(tenant=tenant, name="Main")
        other = Outlet.objects.create(tenant=Tenant.objects.create(name="M", slug="m", status="ACTIVE"), name="Other")
        user = User.objects.create_user("l@l.in", "x")
        Membership.objects.create(user=user, tenant=tenant, role="OWNER")
        token = str(AccessToken.for_user(user))

        async def flow():
            good = WebsocketCommunicator(OutletConsumer.as_asgi(), "/ws/live/")
            await good.connect()
            await good.send_json_to({"token": token, "outlet": outlet.pk})
            self.assertEqual((await good.receive_json_from())["type"], "ready")
            from asgiref.sync import sync_to_async
            await sync_to_async(notify, thread_sensitive=False)(outlet.pk)
            self.assertEqual((await good.receive_json_from())["type"], "changed")
            bad = WebsocketCommunicator(OutletConsumer.as_asgi(), "/ws/live/")
            await bad.connect()
            await bad.send_json_to({"token": token, "outlet": other.pk})
            self.assertEqual((await bad.receive_output())["type"], "websocket.close")
            await good.disconnect()

        async_to_sync(flow)()


class UploadedMediaServedTest(__import__("django.test").test.SimpleTestCase):
    def test_photo_is_served_with_debug_off(self):
        import tempfile, pathlib
        from django.urls import resolve
        with tempfile.TemporaryDirectory() as d:
            pathlib.Path(d, "menu").mkdir(); pathlib.Path(d, "menu", "a.jpg").write_bytes(b"x")
            m = resolve("/media/menu/a.jpg")
            r = m.func(__import__("django.test").test.RequestFactory().get("/"), path=m.kwargs["path"], document_root=d)
            self.assertEqual(b"".join(r.streaming_content), b"x")

class LeadTest(__import__("django.test").test.TestCase):
    def test_demo_request_is_saved_and_checked(self):
        from apps.ops.models import Lead
        good = {"name": "A", "restaurant": "B", "city": "C", "phone": "9876543210"}
        self.assertEqual(self.client.post("/api/v1/public-leads/", good).status_code, 201)
        self.assertEqual(self.client.post("/api/v1/public-leads/", {**good, "phone": "abc"}).status_code, 400)
        self.assertEqual(Lead.objects.count(), 1)
