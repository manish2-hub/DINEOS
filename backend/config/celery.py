import os
from celery import Celery

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
app = Celery("dineos", broker=os.getenv("REDIS_URL"))
app.conf.beat_schedule = {"escalate-orders": {"task": "apps.ops.tasks.escalate_all", "schedule": 15.0}}
app.autodiscover_tasks(["apps.ops"])
