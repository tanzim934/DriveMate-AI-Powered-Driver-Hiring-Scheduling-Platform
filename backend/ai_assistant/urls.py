from django.urls import path

from .views import InterpretView

urlpatterns = [path("ai/interpret/", InterpretView.as_view())]
