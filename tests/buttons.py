"""Account hit targets, routing and feedback. No email is sent by this test."""

import os
from playwright.sync_api import sync_playwright

base = os.getenv("TEST_ORIGIN", "http://127.0.0.1:3000")

with sync_playwright() as pw:
    browser = pw.chromium.launch(
        executable_path=os.getenv("BROWSER_BIN"), args=["--disable-webgl"]
    )
    for mobile in [False, True]:
        page = browser.new_page(
            viewport={"width": 390, "height": 844}
            if mobile
            else {"width": 1366, "height": 800},
            reduced_motion="no-preference",
            is_mobile=mobile,
            has_touch=mobile,
        )
        page.set_default_timeout(30000)
        page.goto(base + "/#login")
        page.locator(".worldCanvas").wait_for()
        page.evaluate("window.initialScene=document.querySelector('.worldCanvas')")
        page.locator("#email").focus()
        submit = page.locator(".gateForm .primary")
        submit.scroll_into_view_if_needed()
        box = submit.bounding_box()
        x, y = box["x"] + 3, box["y"] + box["height"] / 2
        if mobile:
            page.touchscreen.tap(x, y)
        else:
            page.mouse.move(x, y)
            page.wait_for_timeout(300)
            page.mouse.down()
            page.wait_for_timeout(175)
            page.mouse.up()
        page.get_by_text("Enter a valid email address.", exact=True).wait_for()

        def follow(text, stage):
            anchor = page.get_by_role("link", name=text, exact=True)
            if mobile:
                anchor.tap()
            else:
                anchor.click()
            page.locator('form[data-stage="' + stage + '"]').wait_for()
            assert page.evaluate(
                "window.initialScene===document.querySelector('.worldCanvas')"
            )

        follow("Create account", "register")
        follow("Log in", "login")
        follow("Email code", "code")
        follow("Password", "login")
        follow("Forgot password?", "forgot")
        follow("Return to login", "login")
        # Hold the network response until after we have observed the pending UI.
        page.locator("#email").fill("test@example.org")
        page.locator("#pass").fill("test-password")
        held = []
        page.route("**/api/auth/login", lambda route: held.append(route))
        with page.expect_request("**/api/auth/login"):
            submit.click()
        page.locator(".authSpinner").wait_for()
        assert submit.is_disabled() and len(held) == 1
        held[0].fulfill(status=401, json={"detail": "Test sign-in declined"})
        page.get_by_text("Test sign-in declined", exact=True).wait_for()
        assert submit.is_enabled()
        print("Account button checks passed", "touch" if mobile else "desktop")
        page.close()
    browser.close()
