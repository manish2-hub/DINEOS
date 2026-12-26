"""Outside services, connected from the UI. Secrets are encrypted at rest and never sent back to a browser."""
import base64, hashlib, hmac, ipaddress, json, logging, secrets, socket, threading, urllib.error, urllib.request
from urllib.parse import urlparse
from cryptography.fernet import Fernet, InvalidToken
from django.conf import settings
from django.core.mail import EmailMessage, get_connection
from django.db import connection, transaction
from django.utils import timezone
from .models import Integration

log = logging.getLogger(__name__)
# kind -> (public fields, secret fields)
KINDS = {"webhook": (["url"], ["secret"]), "whatsapp": (["phone_id", "template"], ["token"]),
         "razorpay": (["key_id"], ["key_secret"]), "smtp": (["host", "port", "username", "from_email"], ["password"])}

def _box():
    return Fernet(base64.urlsafe_b64encode(hashlib.sha256(settings.SECRET_KEY.encode()).digest()))

def seal(data):
    return _box().encrypt(json.dumps(data).encode()).decode()

def secrets_of(row):
    try:
        return json.loads(_box().decrypt(row.secret.encode())) if row.secret else {}
    except InvalidToken:  # SECRET_KEY changed: the person has to enter the keys again
        return {}

def load(kind, outlet_id=None):
    row = Integration.objects.filter(kind=kind, outlet_id=outlet_id, enabled=True).first()
    return {**row.config, **secrets_of(row)} if row else None

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None

def check_url(url):
    """Webhooks may only reach the public internet, never this server's own network."""
    p = urlparse(url)
    local = settings.DEBUG and p.hostname in ("localhost", "127.0.0.1")
    if local and p.scheme == "http":
        return
    if p.scheme != "https" or not p.hostname:
        raise ValueError("Use an https:// address.")
    try:
        infos = socket.getaddrinfo(p.hostname, p.port or 443)
    except OSError:
        raise ValueError("That host name could not be found.")
    if any(not ipaddress.ip_address(i[4][0].split("%")[0]).is_global for i in infos):
        raise ValueError("Private network addresses are not allowed.")

def http(url, body=None, headers=None, auth=None):
    headers = {"Content-Type": "application/json", **(headers or {})}
    if auth:
        headers["Authorization"] = "Basic " + base64.b64encode(":".join(auth).encode()).decode()
    req = urllib.request.Request(url, body, headers)
    with urllib.request.build_opener(NoRedirect).open(req, timeout=8) as res:
        return res.status, res.read(65536)

def post_webhook(cfg, event, data):
    check_url(cfg["url"])
    body = json.dumps({"event": event, "sent_at": timezone.now().isoformat(), "data": data}, default=str).encode()
    signature = hmac.new(cfg["secret"].encode(), body, hashlib.sha256).hexdigest()
    return http(cfg["url"], body, {"X-DineOS-Signature": "sha256=" + signature})[0]

def emit(outlet_id, event, data):
    """Send after the database commit, off the request thread. A broken receiver never blocks an order."""
    def send():
        try:
            cfg = load("webhook", outlet_id)
            if cfg:
                state, error = "ok", ""
                try:
                    post_webhook(cfg, event, data)
                except Exception as e:
                    state, error = "failed", str(e)[:200]
                Integration.objects.filter(kind="webhook", outlet_id=outlet_id).update(last_status=state, last_error=error)
        finally:
            connection.close()
    transaction.on_commit(lambda: threading.Thread(target=send, daemon=True).start()
                          if Integration.objects.filter(kind="webhook", outlet_id=outlet_id, enabled=True).exists() else None)

def mail(subject, body, to):
    cfg = load("smtp")
    conn = get_connection("django.core.mail.backends.smtp.EmailBackend", host=cfg["host"], port=int(cfg.get("port") or 587),
        username=cfg.get("username"), password=cfg.get("password"), use_tls=True, timeout=10) if cfg else None
    EmailMessage(subject, body, (cfg or {}).get("from_email") or None, [to], connection=conn).send(fail_silently=False)

def razorpay(cfg, path, body=None):
    return json.loads(http("https://api.razorpay.com/v1/" + path, json.dumps(body).encode() if body else None,
                           auth=(cfg["key_id"], cfg["key_secret"]))[1])

def test(kind, cfg, user):
    if kind == "webhook":
        post_webhook(cfg, "test", {"message": "Hello from DineOS"})
    elif kind == "razorpay":
        razorpay(cfg, "payments?count=1")
    elif kind == "whatsapp":
        http(f"https://graph.facebook.com/v21.0/{cfg['phone_id']}", headers={"Authorization": "Bearer " + cfg["token"]})
    elif kind == "smtp":
        mail("DineOS test email", "Email is connected.", user.email)
