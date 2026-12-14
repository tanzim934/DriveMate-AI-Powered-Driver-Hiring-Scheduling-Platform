from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("drivers", "0001_initial"),
    ]

    operations = [
        migrations.AddField(
            model_name="driverprofile",
            name="photo",
            field=models.ImageField(blank=True, null=True, upload_to="driver_photos/"),
        ),
    ]
