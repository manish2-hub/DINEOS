from django.conf import settings
from django.core.mail import send_mail
from rest_framework import serializers
from rest_framework.decorators import api_view, authentication_classes, permission_classes, throttle_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle
from .models import Lead

class LeadIn(serializers.ModelSerializer):
    phone = serializers.RegexField(r"^\+?[\d\s-]{10,20}$")
    class Meta:
        model = Lead
        exclude = ["created_at"]

class LeadThrottle(AnonRateThrottle):
    scope = "lead"
    rate = "5/hour"

@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
@throttle_classes([LeadThrottle])
def lead(request):
    form = LeadIn(data=request.data)
    form.is_valid(raise_exception=True)
    x = form.save()
    # The lead is already saved, so a mail failure must not fail the request.
    send_mail(f"Demo request: {x.restaurant}", f"{x.name}\n{x.restaurant}, {x.city}\n{x.phone}\n\n{x.message}",
              None, [getattr(settings, "LEAD_EMAIL", "nirvatechsolutions@gmail.com")], fail_silently=True)
    return Response({"ok": True}, status=201)
