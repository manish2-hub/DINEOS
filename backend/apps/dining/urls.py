from django.urls import path
from . import views as v
o = "outlets/<int:outlet_id>/"
urlpatterns = [
    path("public/<str:token>/", v.public),
    path(o + "tables/", v.tables),
    path(o + "menu/", v.menu),
    path(o + "dashboard/", v.report),
    path(o + "orders/", v.orders),
    path(o + "orders/<int:order_id>/items/", v.edit_items),
    path(o + "orders/<int:order_id>/assign/", v.assign),
    path(o + "orders/<int:order_id>/lines/<int:line_id>/advance/", v.line_advance),
    path(o + "orders/<int:order_id>/<str:name>/", v.action),
    path(o + "payments/", v.payments),
    path(o + "payments/<int:payment_id>/refund/", v.refund),
    path(o + "tables/<int:table_id>/order/", v.direct),
    path(o + "tables/<int:table_id>/bill/", v.bill),
]
