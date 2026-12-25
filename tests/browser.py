"""Browser smoke test for a disposable local stack. Creates one account and two snapshots."""

import os, uuid, io, zipfile, json
from playwright.sync_api import sync_playwright
from urllib.request import urlopen
from pathlib import Path
import time, re


def code(email, previous=None):
    # Read only the disposable developer inbox, never a production mailbox.
    base = "http://127.0.0.1:8025/api/v1/"
    for _ in range(50):
        if os.getenv("TEST_OTP_PATH"):
            for item in (
                Path(os.environ["TEST_OTP_PATH"]).read_text().splitlines()[::-1]
            ):
                address, number = item.split()
                if address == email and number != previous:
                    return number
        else:
            with urlopen(base + "messages", timeout=3) as response:
                messages = json.load(response)["messages"]
            for m in messages:
                if m["To"][0]["Address"] != email:
                    continue
                with urlopen(base + "message/" + m["ID"], timeout=3) as detail:
                    match = re.search(
                        r"Your code is ([0-9]{6})", json.load(detail)["Text"]
                    )
                    if match and match[1] != previous:
                        return match[1]
        time.sleep(0.4)
    raise AssertionError("Local SMTP catcher did not receive the code")


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(
        headless=True,
        executable_path=os.getenv("BROWSER_BIN"),
        args=["--disable-webgl"],
    )
    page = browser.new_page(
        viewport={"width": 1400, "height": 850}, reduced_motion="reduce"
    )
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on(
        "console", lambda msg: errors.append(msg.text) if msg.type == "error" else None
    )
    base = os.getenv("TEST_ORIGIN", "http://127.0.0.1:3000")
    page.set_default_timeout(60000)
    page.goto(base + "/#register")

    def click(label):
        page.get_by_text(label, exact=True).first.click()
        print(label, flush=True)

    email, password = uuid.uuid4().hex + "@example.org", uuid.uuid4().hex
    page.locator("#display").fill("Local Explorer")
    page.locator("input[type=email]").fill(email)
    page.locator("input[type=password]").fill("short")
    page.locator("form .primary").click()
    page.locator("form [role=alert]").wait_for()
    assert "at least 10 characters" in page.locator("form [role=alert]").inner_text()
    page.locator("input[type=password]").fill(password)
    page.locator("form .primary").click()
    page.locator("#otp").wait_for()
    page.wait_for_url("**/#verify/register")
    page.reload()
    page.locator("#otp:enabled").wait_for()
    first = code(email)
    page.locator("#otp").fill(first)
    page.locator("form .primary").click()
    page.locator('.cv6 a[href="#desk/edit"]').first.click()
    page.locator('input[name="handle"]').fill("dev"+email[:10])
    click("Save profile")
    page.get_by_role("status").first.wait_for()
    page.locator('.cv6 a[href="#app"]').first.click()
    click("Upload ZIP")
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("test/src/lib.ts", "export function run() {return 1}")
        z.writestr("test/src/index.ts", 'import {run} from "./lib"; run()')
    page.locator("input[type=file]").set_input_files(
        dict(name="orbit.zip", mimeType="application/zip", buffer=buf.getvalue())
    )
    click("Analyze repository")
    page.get_by_label("Insights", exact=True).click()
    lab = page.locator("dialog.lab")
    assert lab.locator(".treemap button").count() == 2
    lab.get_by_text("Import matrix", exact=True).click()
    lab.locator(".matrixGrid button:enabled").first.click()
    assert "index.ts" in lab.locator(".evidenceEdge").first.inner_text()
    lab.get_by_text("Test paths", exact=True).click()
    lab.get_by_label("Start tracing from").select_option(label="src/index.ts")
    assert "1 / 1" in lab.locator(".testSummary").inner_text()
    page.keyboard.press("Escape")
    click("Live")
    page.get_by_label("Message", exact=True).fill("Explore here")
    page.get_by_label("Send message").click()
    page.get_by_text("Explore here", exact=False).first.wait_for()
    page.get_by_label("AI Studio", exact=True).click()
    page.locator(".labTabs").get_by_text("Tech debt").click()
    page.get_by_text("Highest branch complexity").wait_for()
    page.keyboard.press("Escape")
    click("Inspect")
    click("Simulate")
    assert "1 / 1" in page.locator(".impactCard").inner_text()
    click("2D")
    page.locator(".react-flow__node").first.wait_for()
    click("Architecture")
    click("Health")
    click("Ask")
    click("Where are the cycles?")
    page.locator(".ref").first.wait_for()
    click("Code")
    page.locator(".monaco-editor textarea").first.focus()
    page.keyboard.press("Control+End")
    page.keyboard.type(" // saved")
    click("Save & analyze")
    page.get_by_text("orbit · draft", exact=True).first.wait_for()
    page.get_by_label("Review", exact=True).click()
    dialog = page.locator("dialog.review")
    dialog.get_by_text("Compare", exact=True).click()
    assert "saved" in dialog.locator(".diffCode").inner_text()
    dialog.get_by_text("Quality", exact=True).click()
    dialog.locator(".checklist").wait_for()
    with page.expect_download() as md:
        dialog.get_by_text("Report .md", exact=True).click()
    assert "Static quality checks" in md.value.path().read_text()
    page.keyboard.press("Escape")
    page.keyboard.press("Control+k")
    page.get_by_placeholder("Search files and commands…").wait_for()
    page.keyboard.press("Escape")
    click("Export")
    with page.expect_download() as d:
        click("Analysis report · JSON")
    report = json.loads(d.value.path().read_bytes())
    assert (
        len(report["nodes"]) == 2
        and len(report["edges"]) == 1
        and "sources" not in report
    )
    page.keyboard.press("Escape")
    page.get_by_label("Back", exact=True).first.click()
    click("Log out")
    page.get_by_text("Explore demo", exact=True).first.wait_for()
    click("Log in")
    click("Forgot password?")
    page.locator('form[data-stage="forgot"] input[type=email]').wait_for()
    page.locator("input[type=email]").fill(email)
    page.locator("form .primary").click()
    page.locator("#otp").wait_for()
    reset = code(email, first)
    page.locator("#otp").fill(reset)
    password = uuid.uuid4().hex
    page.locator("input[type=password]").fill(password)
    page.locator("form .primary").click()
    page.get_by_text("Password updated.", exact=False).wait_for()
    page.locator("input[type=email]").fill(email)
    page.locator("input[type=password]").fill(password)
    page.locator("form .primary").click()
    page.locator('.cv6 a[href="#desk/universe"]').first.click()
    page.locator('.cv6 .dRepoRow').first.wait_for()
    page.locator('.cv6 a[href="#app"]').first.click()
    page.locator(".saved a").first.wait_for()
    assert page.locator(".saved a").count() == 2
    page.goto(base + "/#desk/practice")
    page.get_by_role("heading", name="Interview lab").wait_for()
    click("Start practice")
    page.locator('textarea[name="answer"]').fill(
        "I would verify the import and function behavior because changes can affect callers. "
        "I would add a focused test for both expected results, check error handling, "
        "and compare the trade-off in clarity against extra complexity. "
        "This keeps regressions visible."
    )
    click("Review answer")
    page.get_by_text("Response checklist", exact=False).wait_for()
    assert page.get_by_text("Names a source term", exact=False).is_visible()
    page.goto(base + "/#app")
    other = browser.new_page(reduced_motion="reduce")
    other.goto(base + "/#login")
    other.get_by_text("Email code", exact=True).click()
    other.wait_for_url("**/#code")
    other.get_by_text("Send sign-in code", exact=True).wait_for()
    other.locator("#email").fill(email)
    other.locator("form .primary").click()
    other.locator("#otp").wait_for()
    other.locator("#otp").fill(code(email, reset))
    other.locator("form .primary").click()
    other.locator('.cv6 a[href="#app"]').first.click()
    other.locator(".saved a").first.wait_for()
    click("Active sessions")
    page.locator(".device").nth(1).wait_for()
    page.once("dialog", lambda dialog: dialog.accept())
    click("Sign out other sessions")
    page.locator(".device").nth(1).wait_for(state="detached")
    assert other.request.get(base + "/api/session").json()["email"] is None
    browser.close()
    assert not errors, errors
    print("Browser smoke passed.")
