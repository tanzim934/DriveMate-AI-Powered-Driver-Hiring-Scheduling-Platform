from django.urls import path

from . import views

urlpatterns = [
    path("bookings/", views.BookingListCreateView.as_view()),
    path("bookings/<int:pk>/accept/", views.BookingActionView.as_view(action="accept")),
    path("bookings/<int:pk>/reject/", views.BookingActionView.as_view(action="reject")),
    path("bookings/<int:pk>/complete/", views.BookingActionView.as_view(action="complete")),
    path("bookings/<int:pk>/cancel/", views.BookingActionView.as_view(action="cancel")),
    path("bookings/<int:pk>/review/", views.BookingReviewView.as_view()),
    path("bookings/<int:pk>/payment/", views.BookingPaymentView.as_view()),
    path("bookings/<int:pk>/chat/", views.BookingChatView.as_view()),
    path("notifications/", views.NotificationListView.as_view()),
    path("notifications/read-all/", views.NotificationReadAllView.as_view()),
    path("notifications/<int:pk>/read/", views.NotificationReadView.as_view()),
    path("admin/stats/", views.AdminStatsView.as_view()),
    path("admin/audit/", views.AdminAuditView.as_view()),
]
