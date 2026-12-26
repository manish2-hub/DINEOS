# Plan
Architecture: modular monolith. React -> Nginx -> Django ASGI (REST + Channels) -> PostgreSQL; Redis; Celery.

## ERD (core)
Tenant 1-N Outlet; User N-N Tenant via Membership (role, outlets); Outlet 1-N Subscription N-1 Plan
Outlet 1-N Table 1-N QRToken, TableSession; TableSession 1-N CustomerOrder, Invoice
CustomerOrder 1-N OrderItem, OrderEvent, KitchenTicket (N-1 KitchenStation)
Invoice 1-N InvoiceLine, Payment

## Routes
/login; /platform/{dashboard,tenants,plans,audit}
/app/{dashboard,outlets,tables,menu,staff,orders,reports,subscription,settings}
/waiter/{queue,tables,orders/:id}; /kds; /cashier/{sessions,invoices/:id}
/q/:token/{menu,cart,status,bill}

## Permissions (outlet scoped except Super Admin)
| Area | Owner | Manager | Waiter | Kitchen | Cashier |
|---|---|---|---|---|---|
| Menu/tables/staff | yes | assigned | no | no | no |
| Claim/approve order | yes | yes | yes | no | no |
| KDS update | yes | yes | served only | yes | no |
| Billing/payment | yes | yes | request bill | no | yes |
| Subscription | yes | no | no | no | no |
Super Admin: tenants, plans, platform audit.

## Milestones
P1 foundation, P2 SaaS, P3 setup, P4 ordering, P5 KDS, P6 billing, P7 reports/advanced, P8 production.
