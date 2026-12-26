import unittest
from datetime import datetime, timedelta
from decimal import Decimal as D
from domain.rules import *

T = datetime(2026, 1, 1)

class Workflow(unittest.TestCase):
    def setUp(self):
        self.stock, self.s = Stock(D(10)), Session()

    def order(self, qty=2, i=1):
        return Order(i, self.s, [(self.stock, D(qty))], T)

    def test_first_waits_then_repeat_goes_to_kitchen(self):
        a = self.order(); submit(a, repeat_to_kds=True)
        self.assertEqual(a.status, "PENDING_APPROVAL")
        claim(a, 1); approve(a, 1)
        b = self.order(i=2); submit(b, repeat_to_kds=True)
        self.assertEqual(b.status, "NEW")
        c = self.order(i=3); submit(c)  # Starter: no direct repeat
        self.assertEqual(c.status, "PENDING_APPROVAL")

    def test_second_claim_rejected(self):
        a = self.order(); claim(a, 1)
        with self.assertRaises(RuleError):
            claim(a, 2)

    def test_reserve_then_deduct(self):
        a = self.order(); submit(a, by_waiter=True)
        self.assertEqual((self.stock.on_hand, self.stock.reserved), (10, 2))
        for s in ("PREPARING", "READY", "SERVED"):
            advance(a, s)
        self.assertEqual((self.stock.on_hand, self.stock.reserved), (8, 0))
        with self.assertRaises(RuleError):
            cancel(a)

    def test_cancel_releases(self):
        a = self.order(); submit(a, by_waiter=True); cancel(a)
        self.assertEqual((self.stock.on_hand, self.stock.reserved), (10, 0))
        self.assertEqual([m[0] for m in self.stock.ledger], ["RESERVE", "RELEASE"])

    def test_shortage_reserves_nothing(self):
        a = Order(1, self.s, [(self.stock, D(6)), (self.stock, D(6))], T)
        with self.assertRaises(RuleError):
            submit(a, by_waiter=True)
        self.assertEqual(self.stock.reserved, 0)

    def test_closed_session(self):
        self.s.closed = True
        with self.assertRaises(RuleError):
            submit(self.order())

    def test_escalates_once(self):
        a = self.order()
        self.assertFalse(escalate(a, T + timedelta(seconds=89), True))
        self.assertTrue(escalate(a, T + timedelta(seconds=90), True))
        self.assertFalse(escalate(a, T + timedelta(seconds=200), True))

    def test_grace(self):
        self.assertEqual(access(T, T), "GRACE")
        self.assertEqual(access(T + timedelta(days=7), T), "RESTRICTED")

    def test_bill_and_payment_retry(self):
        self.assertEqual(bill([D(500), D(300), D(200)])["total"], D(1000))
        self.assertEqual(bill([D(1000)], True, D(5))["total"], D(1050))
        p = {}
        self.assertEqual(pay(D(1000), p, "k", "UPI", D(400)), 600)
        self.assertEqual(pay(D(1000), p, "k", "UPI", D(400)), 600)
        with self.assertRaises(RuleError):
            pay(D(1000), p, "j", "CASH", D(601))

if __name__ == "__main__":
    unittest.main()
