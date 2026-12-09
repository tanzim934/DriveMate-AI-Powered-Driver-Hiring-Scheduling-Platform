"""
MySQL/MariaDB (XAMPP) ব্যবহারের জন্য PyMySQL-কে mysqlclient হিসেবে চালানো।
Django settings লোড হওয়ার আগেই এটি চলে।
"""
try:
    import pymysql

    pymysql.install_as_MySQLdb()
    # Django MySQL backend mysqlclient >= 2.2.1 চায়; PyMySQL-এর version এটা মেলায়
    pymysql.version_info = (2, 2, 1, "final", 0)
except ImportError:
    pass
