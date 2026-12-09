from drivers.testing import BaseAPITest, tomorrow


class BookingFlowTests(BaseAPITest):
    def book(self, user=None, driver=None, **over):
        c = self.client_for(user or self.customer)
        body = {**self.trip(**over), "driver_id": (driver or self.d1).id}
        return c.post("/api/bookings/", body, format="json")

    def test_create_booking_computes_fare_on_server(self):
        r = self.book(total_fare=1)  # client-পাঠানো fare উপেক্ষিত
        self.assertEqual(r.status_code, 201)
        self.assertEqual(r.data["total_fare"], 900)
        self.assertEqual(r.data["status"], "requested")
        self.assertEqual(r.data["end_time"], "17:00")
        self.assertEqual(r.data["driver_name"], "rahim")

    def test_double_booking_prevented(self):
        self.assertEqual(self.book().status_code, 201)
        r = self.book(user=self.customer2, start_time="16:00")  # ১৫:০০–১৭:০০ এর সাথে overlap
        self.assertEqual(r.status_code, 409)
        # একই ড্রাইভারের অন্য সময় ঠিক আছে
        self.assertEqual(self.book(user=self.customer2, start_time="17:00").status_code, 201)
        # অন্য ড্রাইভারের একই সময় ঠিক আছে
        self.assertEqual(self.book(user=self.customer2, driver=self.d2).status_code, 201)

    def test_cancelled_or_rejected_frees_the_slot(self):
        b = self.book().data["id"]
        self.assertEqual(self.client_for(self.d1.user).post(f"/api/bookings/{b}/reject/").status_code, 200)
        self.assertEqual(self.book(user=self.customer2).status_code, 201)

    def test_cannot_book_ineligible_driver(self):
        self.assertEqual(self.book(driver=self.d_pending).status_code, 409)       # pending
        self.assertEqual(self.book(driver=self.d2, vehicle_category="suv").status_code, 409)  # গাড়ি নেই
        self.assertEqual(self.book(pickup_location="Gulshan", destination="Airport").status_code, 409)  # এলাকা নেই
        self.assertEqual(self.book(date="2020-01-01").status_code, 400)
        c = self.client_for(self.customer)
        self.assertEqual(c.post("/api/bookings/", {**self.trip(), "driver_id": 9999}, format="json").status_code, 404)

    def test_driver_accept_complete_payment_review(self):
        bid = self.book().data["id"]
        drv, cust = self.client_for(self.d1.user), self.client_for(self.customer)
        self.assertEqual(cust.post(f"/api/bookings/{bid}/review/", {"rating": 5}, format="json").status_code, 409)  # complete আগে নয়
        self.assertEqual(drv.post(f"/api/bookings/{bid}/complete/").status_code, 409)  # accept আগে নয়
        self.assertEqual(drv.post(f"/api/bookings/{bid}/accept/").data["status"], "accepted")
        done = drv.post(f"/api/bookings/{bid}/complete/")
        self.assertEqual(done.data["status"], "completed")
        self.assertEqual(done.data["payment"], {"amount": 900, "method": "cash", "status": "paid"})
        r = cust.post(f"/api/bookings/{bid}/review/", {"rating": 4, "comment": "ভালো"}, format="json")
        self.assertEqual(r.status_code, 201)
        self.assertEqual(r.data["review"]["rating"], 4)
        self.assertEqual(cust.post(f"/api/bookings/{bid}/review/", {"rating": 5}, format="json").status_code, 409)  # duplicate
        self.d1.refresh_from_db()
        self.assertEqual(float(self.d1.rating), 4.0)
        self.assertEqual(self.d1.rating_count, 1)

    def test_rating_validation(self):
        bid = self.book().data["id"]
        drv, cust = self.client_for(self.d1.user), self.client_for(self.customer)
        drv.post(f"/api/bookings/{bid}/accept/"); drv.post(f"/api/bookings/{bid}/complete/")
        self.assertEqual(cust.post(f"/api/bookings/{bid}/review/", {"rating": 9}, format="json").status_code, 400)

    def test_cancel_rules(self):
        bid = self.book().data["id"]
        self.assertEqual(self.client_for(self.customer2).post(f"/api/bookings/{bid}/cancel/").status_code, 404)  # অন্যের বুকিং
        self.assertEqual(self.client_for(self.customer).post(f"/api/bookings/{bid}/cancel/").data["status"], "cancelled")
        self.assertEqual(self.client_for(self.customer).post(f"/api/bookings/{bid}/cancel/").status_code, 409)  # আবার নয়

    def test_status_timeline_and_booking_chat_are_live_and_scoped(self):
        created = self.book()
        bid = created.data["id"]
        self.assertEqual([event["status"] for event in created.data["timeline"]], ["requested"])

        customer = self.client_for(self.customer)
        driver = self.client_for(self.d1.user)
        outsider = self.client_for(self.customer2)

        sent = customer.post(f"/api/bookings/{bid}/chat/", {"body": "আমি DIU gate-এ থাকব"}, format="json")
        self.assertEqual(sent.status_code, 201)
        self.assertTrue(sent.data["is_mine"])
        self.assertEqual(driver.get(f"/api/bookings/{bid}/chat/").data["messages"][0]["body"], "আমি DIU gate-এ থাকব")
        self.assertEqual(outsider.get(f"/api/bookings/{bid}/chat/").status_code, 404)
        self.assertEqual(outsider.post(f"/api/bookings/{bid}/chat/", {"body": "hello"}, format="json").status_code, 404)
        self.assertEqual(customer.post(f"/api/bookings/{bid}/chat/", {"body": "   "}, format="json").status_code, 400)

        driver.post(f"/api/bookings/{bid}/accept/")
        updated = customer.get("/api/bookings/").data[0]
        self.assertEqual(updated["status"], "accepted")
        self.assertEqual([event["status"] for event in updated["timeline"]], ["requested", "accepted"])

        after = customer.get(f"/api/bookings/{bid}/chat/?after_id={sent.data['id']}")
        self.assertEqual(after.data["messages"], [])

    def test_notification_center_is_personal_and_readable(self):
        booking = self.book().data
        driver = self.client_for(self.d1.user)
        customer = self.client_for(self.customer)
        stranger = self.client_for(self.customer2)

        driver_notifications = driver.get("/api/notifications/")
        self.assertEqual(driver_notifications.data["unread_count"], 1)
        notification = driver_notifications.data["notifications"][0]
        self.assertEqual(notification["kind"], "new_booking")
        self.assertEqual(notification["booking_id"], booking["id"])
        self.assertEqual(stranger.get("/api/notifications/").data["unread_count"], 0)

        driver.post(f"/api/notifications/{notification['id']}/read/")
        self.assertEqual(driver.get("/api/notifications/").data["unread_count"], 0)
        driver.post(f"/api/bookings/{booking['id']}/accept/")
        customer_notification = customer.get("/api/notifications/")
        self.assertEqual(customer_notification.data["notifications"][0]["kind"], "booking_accept")
        self.assertEqual(customer.post("/api/notifications/read-all/").status_code, 200)
        self.assertEqual(customer.get("/api/notifications/").data["unread_count"], 0)

    def test_booking_coordinates_are_saved_for_history_route_map(self):
        response = self.book(pickup_lat=23.7465, pickup_lng=90.3745,
                             destination_lat=23.8583, destination_lng=90.2667)
        self.assertEqual(response.status_code, 201)
        self.assertAlmostEqual(response.data["pickup_lat"], 23.7465)
        self.assertAlmostEqual(response.data["destination_lng"], 90.2667)

    def test_role_and_ownership_permissions(self):
        bid = self.book().data["id"]
        self.assertEqual(self.client_for(self.d2.user).post(f"/api/bookings/{bid}/accept/").status_code, 404)  # অন্য ড্রাইভার
        self.assertEqual(self.client_for(self.customer).post(f"/api/bookings/{bid}/accept/").status_code, 403)
        self.assertEqual(self.client_for(self.admin).post(f"/api/bookings/{bid}/accept/").status_code, 403)
        self.assertEqual(self.client_for(self.admin).post(f"/api/bookings/{bid}/cancel/").status_code, 200)
        self.assertEqual(self.client_for(self.d1.user).post("/api/bookings/", {}, format="json").status_code, 403)

    def test_visibility_per_role_and_stats(self):
        self.book()
        self.book(user=self.customer2, driver=self.d2)
        self.assertEqual(len(self.client_for(self.customer).get("/api/bookings/").data), 1)
        self.assertEqual(len(self.client_for(self.d1.user).get("/api/bookings/").data), 1)
        self.assertEqual(len(self.client_for(self.d_pending.user).get("/api/bookings/").data), 0)
        self.assertEqual(len(self.client_for(self.admin).get("/api/bookings/").data), 2)
        s = self.client_for(self.admin).get("/api/admin/stats/").data
        self.assertEqual((s["approved_drivers"], s["pending_drivers"], s["total_bookings"]), (2, 1, 2))

    def test_accept_blocks_when_driver_has_clashing_accepted_booking(self):
        from bookings.models import Booking
        bid = self.book().data["id"]
        # DB-তে সরাসরি একটি clashing accepted বুকিং বসিয়ে accept-এর safety-net পরীক্ষা
        Booking.objects.create(customer=self.customer2, driver=self.d1, service_type="one_way", vehicle_category="sedan",
                               pickup_location="DIU", destination="Savar", date=tomorrow(), start_time="16:00",
                               end_time="18:00", total_fare=900, status="accepted")
        self.assertEqual(self.client_for(self.d1.user).post(f"/api/bookings/{bid}/accept/").status_code, 409)
