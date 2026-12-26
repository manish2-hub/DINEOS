from rest_framework.test import APITestCase
from apps.accounts.models import User
from .models import Tenant, Outlet, Membership

class IsolationTests(APITestCase):
    def setUp(self):
        self.a = Tenant.objects.create(name="A", slug="a", status="ACTIVE")
        b = Tenant.objects.create(name="B", slug="b", status="ACTIVE")
        self.a1 = Outlet.objects.create(tenant=self.a, name="A1")
        self.a2 = Outlet.objects.create(tenant=self.a, name="A2")
        self.b1 = Outlet.objects.create(tenant=b, name="B1")

    def ids(self, role, outlets=()):
        u = User.objects.create_user(f"{role}@x.com", "pw")
        Membership.objects.create(user=u, tenant=self.a, role=role).outlets.set(outlets)
        self.client.force_authenticate(u)
        return [o["id"] for o in self.client.get("/api/v1/outlets/").json()]

    def test_owner_sees_only_own_tenant(self):
        self.assertEqual(self.ids("OWNER"), [self.a1.id, self.a2.id])

    def test_waiter_sees_only_assigned_even_if_bad_row(self):
        self.assertEqual(self.ids("WAITER", [self.a1, self.b1]), [self.a1.id])

    def test_anonymous_denied(self):
        self.assertEqual(self.client.get("/api/v1/outlets/").status_code, 401)
