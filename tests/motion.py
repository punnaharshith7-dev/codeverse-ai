"""Offline WebGL and touch regression test. Pass the built preview as the first argument."""

import os
from pathlib import Path
import sys

from playwright.sync_api import sync_playwright


def exercise(browser, url):
    page = browser.new_page(
        viewport={"width": 1040, "height": 700}, reduced_motion="reduce"
    )
    page.set_default_timeout(90000)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on(
        "console", lambda msg: errors.append(msg.text) if msg.type == "error" else None
    )
    page.goto(url + "#login")
    scene = page.locator(".universe")
    page.locator('.universe[data-renderer="webgl"]').wait_for()
    assert not page.get_by_label("Pause animation").count()
    original = scene.screenshot()
    scene.press("ArrowRight")
    page.get_by_label("Zoom in scene").click()
    assert scene.screenshot() != original
    page.get_by_label("Reset scene").click()
    for name in ["Flux knot", "Solar drift", "Violet orbit"]:
        page.get_by_label("Next scene").click()
        page.locator('.universe[data-renderer="webgl"]').wait_for()
        assert scene.get_attribute("aria-label").startswith(name)
        scene.screenshot()
    print("Three WebGL scenes and manual controls passed")
    page.emulate_media(reduced_motion="no-preference")
    page.get_by_label("Pause animation").wait_for()
    page.mouse.move(860, 250)
    page.wait_for_selector(".gate[data-lean]")
    page.wait_for_function(
        """getComputedStyle(document.querySelector('.gateForm'), '::after').transform !== 'none'"""
    )
    assert (
        page.locator(".gateForm").evaluate("el=>getComputedStyle(el).transform")
        == "none"
    )
    page.locator("#email").focus()
    page.wait_for_function("""document.activeElement.id === 'email' &&
        getComputedStyle(document.querySelector('.gateForm')).transform === 'none'""")
    print("Card focus passed")
    page.get_by_label("Pause animation").click()
    page.get_by_label("Resume animation").click()
    # Exercise the switch to Canvas after a real context loss.
    page.locator(".worldCanvas").evaluate(
        "(canvas)=>canvas.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext()"
    )
    page.locator('.universe[data-renderer="canvas"]').wait_for()
    page.get_by_text("Back to home").click()
    page.locator(".cosmos canvas").first.wait_for()
    page.mouse.click(750, 328)
    page.mouse.wheel(0, 704)
    page.wait_for_timeout(1100)
    page.screenshot()
    page.goto(url + "#p/demo/impact")
    page.locator(".studio .cam").wait_for()
    page.wait_for_timeout(700)
    page.screenshot()
    page.get_by_text("2D", exact=True).first.click()
    edge = page.locator(".react-flow__edge.animated").first
    edge.wait_for(state="attached")
    page.emulate_media(reduced_motion="reduce")
    edge.wait_for(state="detached")
    assert not errors, errors
    print("Card focus, pause, context loss, landing and graph shaders passed")
    page.close()


def touch(browser, url):
    page = browser.new_page(
        is_mobile=True,
        has_touch=True,
        reduced_motion="reduce",
        viewport={"width": 390, "height": 844},
    )
    page.set_default_timeout(90000)
    page.goto(url + "#login")
    canvas = page.locator(".worldCanvas")
    canvas.wait_for()
    before = canvas.screenshot()
    cdp = page.context.new_cdp_session(page)
    for x in range(90, 310, 30):
        cdp.send(
            "Input.dispatchTouchEvent",
            {
                "type": "touchStart" if x == 90 else "touchMove",
                "touchPoints": [{"x": x, "y": 130}],
            },
        )
    cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
    page.wait_for_timeout(350)
    assert before != canvas.screenshot()
    assert page.evaluate("document.body.scrollWidth<=innerWidth")
    page.get_by_label("Next scene").tap()
    page.get_by_label("Zoom in scene").tap()
    page.close()
    print("Mobile rotation, scene controls and layout passed")


if __name__ == "__main__":
    preview = Path(
        sys.argv[1] if len(sys.argv) > 1 else "web/Codeverse-Preview.html"
    ).resolve(strict=True)
    with sync_playwright() as playwright:
        chromium = playwright.chromium.launch(
            executable_path=os.getenv("BROWSER_BIN"),
            args=[
                "--use-gl=angle",
                "--use-angle=swiftshader",
                "--enable-unsafe-swiftshader",
            ],
        )
        try:
            exercise(chromium, preview.as_uri())
            touch(chromium, preview.as_uri())
        finally:
            chromium.close()
