from django.conf import settings
from django.core.files.storage import FileSystemStorage


class PrivateFileSystemStorage(FileSystemStorage):
    """Keep driver licence files outside MEDIA_ROOT; serve only through an authenticated view."""

    def __init__(self, *args, **kwargs):
        kwargs.setdefault("location", settings.BASE_DIR / "private_media")
        kwargs.setdefault("base_url", None)
        super().__init__(*args, **kwargs)
