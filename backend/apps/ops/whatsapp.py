"""WhatsApp Cloud API adapter. Off until WHATSAPP_TOKEN and WHATSAPP_PHONE_ID are set; needs an approved template."""
import json
import logging
import os
import threading
import urllib.request

log = logging.getLogger(__name__)

def configured():
    return bool(os.getenv("WHATSAPP_TOKEN") and os.getenv("WHATSAPP_PHONE_ID"))

def send_template(to, template, params, cfg=None):
    cfg = cfg or {"token": os.getenv("WHATSAPP_TOKEN"), "phone_id": os.getenv("WHATSAPP_PHONE_ID")}
    body = {"messaging_product": "whatsapp", "to": to, "type": "template", "template": {
        "name": template, "language": {"code": os.getenv("WHATSAPP_LANG", "en")},
        "components": [{"type": "body", "parameters": [{"type": "text", "text": str(p)} for p in params]}]}}
    req = urllib.request.Request(f"https://graph.facebook.com/v21.0/{cfg['phone_id']}/messages",
        json.dumps(body).encode(), {"Authorization": "Bearer " + cfg["token"], "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=8) as res:
            return res.status < 300
    except Exception as e:
        log.warning("WhatsApp not sent: %s", e)
        return False

def order_alert(phone, outlet_id, outlet_name, table_label):
    """Uses the restaurant's own connection, else the platform's, else the server settings."""
    from .integrations import load
    cfg = load("whatsapp", outlet_id) or load("whatsapp")
    if phone and (cfg or configured()):
        template = (cfg or {}).get("template") or os.getenv("WHATSAPP_ORDER_TEMPLATE", "new_order")
        threading.Thread(target=send_template, daemon=True, args=(phone, template, [outlet_name, table_label], cfg)).start()
