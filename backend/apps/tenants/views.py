from rest_framework import serializers
from rest_framework.generics import ListAPIView
from rest_framework.response import Response
from rest_framework.views import APIView
from .selectors import outlets_for

class OutletSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    name = serializers.CharField()
    timezone = serializers.CharField()

class Outlets(ListAPIView):
    serializer_class = OutletSerializer

    def get_queryset(self):
        return outlets_for(self.request.user).order_by("id")

class Me(APIView):
    def get(self, request):
        u = request.user
        return Response({"email": u.email, "is_super_admin": u.is_superuser,
            "memberships": list(u.memberships.filter(is_active=True).values("tenant_id", "role"))})
