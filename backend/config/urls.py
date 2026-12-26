from django.urls import path
from django.urls import include, path
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView
from apps.tenants.views import Me, Outlets

class Login(TokenObtainPairView):
    throttle_scope = "login"

urlpatterns = [
    path("api/v1/auth/login/", Login.as_view()),
    path("api/v1/auth/refresh/", TokenRefreshView.as_view()),
    path("api/v1/auth/me/", Me.as_view()),
    path("api/v1/outlets/", Outlets.as_view()),
    path("api/v1/", include("apps.dining.urls")),
    path("api/v1/", include("apps.ops.urls")),
]

from django.conf import settings
from django.conf.urls.static import static
urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)  # development only
