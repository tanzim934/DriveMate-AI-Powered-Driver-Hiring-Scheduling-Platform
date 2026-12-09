from django.urls import path

from . import extras_views, views

urlpatterns = [
    path("drivers/me/", views.DriverMeView.as_view()),
    path("drivers/me/earnings/", views.DriverEarningsView.as_view()),
    path("drivers/me/photo/", extras_views.DriverPhotoView.as_view()),
    path("drivers/me/license-document/", extras_views.DriverLicenseDocumentView.as_view()),
    path("admin/drivers/<int:pk>/license-document/", extras_views.DriverLicenseDocumentDownloadView.as_view()),
    path("drivers/me/availability/", views.DriverAvailabilityView.as_view()),
    path("drivers/me/availability/<int:pk>/", views.DriverAvailabilityView.as_view()),
    path("drivers/<int:pk>/availability-calendar/", views.DriverCalendarPreviewView.as_view()),
    path("drivers/match/", views.DriverMatchView.as_view()),
    path("routes/estimate/", extras_views.RouteEstimateView.as_view()),
    path("admin/drivers/", views.AdminDriverListView.as_view()),
    path("admin/drivers/<int:pk>/profile/", views.AdminDriverProfileView.as_view()),
    path("admin/drivers/<int:pk>/decision/", views.AdminDriverDecisionView.as_view()),
    path("admin/availability/import/", views.AvailabilityImportView.as_view()),
]
