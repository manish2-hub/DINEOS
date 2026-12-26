"""Live updates. The socket only says "something changed"; screens then refetch through the permission-checked API."""
import logging
import re
from asgiref.sync import async_to_sync
from channels.db import database_sync_to_async
from channels.generic.websocket import AsyncJsonWebsocketConsumer
from channels.layers import get_channel_layer
from rest_framework_simplejwt.tokens import AccessToken

log = logging.getLogger(__name__)

def notify(outlet_id):
    try:
        async_to_sync(get_channel_layer().group_send)(f"outlet-{outlet_id}", {"type": "changed"})
    except Exception:  # screens still poll, so a Redis outage must not fail an order
        log.warning("live update not sent", exc_info=True)

class NotifyMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        response = self.get_response(request)
        if request.method not in ("GET", "HEAD", "OPTIONS") and response.status_code < 400:
            staff = re.match(r"^/api/v1/outlets/(\d+)/", request.path)
            public = re.match(r"^/api/v1/public/([^/]+)/", request.path)
            if staff:
                notify(staff[1])
            elif public:
                from apps.dining.models import Table
                for pk in Table.objects.filter(qr_token=public[1]).values_list("outlet_id", flat=True):
                    notify(pk)
        return response

@database_sync_to_async
def allowed(token, outlet):
    from apps.accounts.models import User
    from apps.tenants.selectors import outlets_for
    try:
        user = User.objects.get(pk=AccessToken(token)["user_id"], is_active=True)
        return outlets_for(user).filter(pk=int(outlet)).exists()
    except Exception:
        return False

class OutletConsumer(AsyncJsonWebsocketConsumer):
    group = None

    async def receive_json(self, content, **kwargs):  # the token travels in a message, never in the URL
        if self.group or not isinstance(content, dict) or not await allowed(content.get("token", ""), content.get("outlet")):
            return await self.close(code=4001)
        self.group = f"outlet-{int(content['outlet'])}"
        await self.channel_layer.group_add(self.group, self.channel_name)
        await self.send_json({"type": "ready"})

    async def changed(self, event):
        await self.send_json({"type": "changed"})

    async def disconnect(self, code):
        if self.group:
            await self.channel_layer.group_discard(self.group, self.channel_name)
