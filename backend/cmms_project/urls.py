from pathlib import Path

from django.conf import settings
from django.contrib import admin
from django.http import FileResponse, HttpResponse, JsonResponse
from django.urls import include, path, re_path


def serve_spa(request, resource_path=""):
    """Serve built React static assets or fall back to index.html for SPA routes."""
    dist_dir: Path = settings.FRONTEND_DIST_DIR
    if not dist_dir.exists():
        return HttpResponse(
            "<h1>TorqCMMS API is running</h1>"
            "<p>API endpoints are available under <a href='/api/'>/api/</a> and "
            "Django Admin under <a href='/admin/'>/admin/</a>.</p>"
            "<p>Build the React frontend (<code>npm run build</code> in <code>frontend/</code>) "
            "to serve the full UI here.</p>",
            content_type="text/html",
        )

    if resource_path:
        candidate = (dist_dir / resource_path).resolve()
        if str(candidate).startswith(str(dist_dir.resolve())) and candidate.is_file():
            return FileResponse(open(candidate, "rb"))

    index_file = dist_dir / "index.html"
    if index_file.is_file():
        return FileResponse(open(index_file, "rb"), content_type="text/html")

    return JsonResponse({"detail": "Frontend build not found."}, status=404)


def health_check(request):
    return JsonResponse({"status": "ok", "service": "TorqCMMS API"})


urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/health/", health_check, name="health-check"),
    path("api/", include("maintenance.urls")),
    re_path(r"^(?P<resource_path>.*)$", serve_spa, name="spa"),
]
