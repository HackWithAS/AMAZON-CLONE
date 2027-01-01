"""Exercise the actual local storefront in Chromium with no external services."""

from contextlib import contextmanager
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import os
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]


@contextmanager
def local_server():
    class Handler(SimpleHTTPRequestHandler):
        def log_message(self, *_args):
            pass

    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=str(ROOT)))
    thread = Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        yield f"http://127.0.0.1:{server.server_address[1]}"
    finally:
        server.shutdown()
        server.server_close()
        thread.join()


def run(browser, url):
    for width in (320, 390, 768, 1440):
        context = browser.new_context(viewport={"width": width, "height": 850})
        page = context.new_page()
        errors = []
        outside = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("request", lambda request: outside.append(request.url) if not request.url.startswith(url) else None)
        page.goto(url)

        expect(page.locator(".product-card")).to_have_count(12)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), width
        assert page.locator("img").evaluate_all("(imgs) => imgs.every(i => i.complete && i.naturalWidth > 0)")
        page.locator("#search-input").fill("game controller")
        expect(page.locator(".product-card")).to_have_count(1)
        expect(page.locator("#search-input")).to_be_focused()
        page.locator("#search-input").press("Enter")
        expect(page.locator("#catalog-heading")).to_be_focused()
        page.keyboard.press("Tab")
        expect(page.locator("#sort")).to_be_focused()
        page.locator("#search-input").fill("nonexistent product")
        expect(page.locator("#empty-results")).to_be_visible()
        clear_filters = page.get_by_role("button", name="Clear filters")
        clear_filters.focus()
        page.keyboard.press("Enter")
        expect(page.locator("#catalog-heading")).to_be_focused()
        expect(page.locator(".product-card")).to_have_count(12)
        page.keyboard.press("Tab")
        expect(page.locator("#sort")).to_be_focused()

        page.locator('[data-browse="kitchen"]').focus()
        page.keyboard.press("Enter")
        expect(page.locator("#catalog-heading")).to_be_focused()
        expect(page.locator(".product-card")).to_have_count(4)
        page.locator("#under-25").check()
        expect(page.locator(".product-card")).to_have_count(2)
        page.locator("#sort").select_option("price-low")
        expect(page.locator(".product-card h3").first).to_have_text("Mixing bowl set")
        page.locator("#reset-filters").click()

        # History restoration can set native controls without an input/change event.
        page.evaluate("""() => {
            document.querySelector('#search-input').value = 'puzzle';
            document.querySelector('#search-category').value = 'toys';
            document.querySelector('#under-25').checked = true;
            window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
        }""")
        expect(page.locator(".product-card")).to_have_count(1)
        expect(page.locator(".product-card h3").first).to_have_text("Jigsaw puzzle")
        expect(page.locator('[data-category="toys"]')).to_have_attribute("aria-pressed", "true")
        page.locator("#reset-filters").click()

        controller_card = page.locator(".product-card").filter(has_text="Wireless game controller")
        expect(controller_card.locator(".product-quantity")).to_have_text("Not in cart")
        controller_add = page.get_by_role("button", name="Add Wireless game controller to cart")
        controller_add.focus()
        page.keyboard.press("Enter")
        expect(controller_card.locator(".product-quantity")).to_have_text("1 in cart")
        expect(controller_add).to_be_focused()
        controller_add.click()
        expect(controller_card.locator(".product-quantity")).to_have_text("2 in cart")
        page.get_by_role("button", name="Add Jigsaw puzzle to cart").click()
        expect(page.locator("#cart-count")).to_have_text("3")
        page.locator("#open-cart").click()
        expect(page.get_by_role("dialog")).to_be_visible()
        expect(page.locator("#subtotal")).to_have_text("$92.97")
        increase = page.get_by_role("button", name="Increase quantity of Wireless game controller")
        increase.focus()
        page.keyboard.press("Enter")
        expect(page.locator("#subtotal")).to_have_text("$132.96")
        expect(page.get_by_role("button", name="Increase quantity of Wireless game controller")).to_be_focused()
        page.get_by_role("button", name="Decrease quantity of Wireless game controller").click()
        expect(page.locator("#subtotal")).to_have_text("$92.97")
        if width > 640:
            # Pointer movement across the drawer edge must not turn an inside
            # gesture into a backdrop dismissal, while a true outside tap does.
            bounds = page.locator("#cart-dialog").bounding_box()
            assert bounds and bounds["x"] > 8
            edge = bounds["x"]
            y = bounds["y"] + 200
            page.mouse.move(edge + 2, y)
            page.mouse.down()
            page.mouse.move(edge - 2, y)
            page.mouse.up()
            expect(page.get_by_role("dialog")).to_be_visible()
            page.mouse.move(edge - 2, y)
            page.mouse.down()
            page.mouse.move(edge + 2, y)
            page.mouse.up()
            expect(page.get_by_role("dialog")).to_be_visible()
            page.mouse.click(edge - 8, y)
            expect(page.get_by_role("dialog")).not_to_be_visible()
            expect(page.locator("#open-cart")).to_be_focused()
            page.locator("#open-cart").click()
            expect(page.get_by_role("dialog")).to_be_visible()
        page.keyboard.press("Escape")
        expect(page.get_by_role("dialog")).not_to_be_visible()
        expect(page.locator("#open-cart")).to_be_focused()

        page.reload()
        expect(page.locator("#cart-count")).to_have_text("3")
        page.locator("#open-cart").click()
        page.get_by_role("button", name="Remove Jigsaw puzzle").click()
        expect(page.locator("#subtotal")).to_have_text("$79.98")
        page.locator("#clear-cart").click()
        expect(page.locator("#cart-empty")).to_be_visible()
        expect(page.locator("#subtotal")).to_have_text("$0.00")
        page.reload()
        expect(page.locator("#cart-count")).to_have_text("0")
        expect(controller_card.locator(".product-quantity")).to_have_text("Not in cart")

        # Simulate a late/missing cross-tab event at a foreground boundary.
        # A same-document storage write deliberately does not send a storage event.
        page.evaluate("localStorage.setItem('amazon-clone-demo.cart.v1', JSON.stringify({ car: 2 }))")
        page.locator("#open-cart").click()
        expect(page.locator("#cart-count")).to_have_text("2")
        expect(page.locator("#subtotal")).to_have_text("$39.98")
        page.get_by_role("button", name="Increase quantity of Mini racing car set").click()
        expect(page.locator("#cart-dialog [role=status]")).to_have_text("Mini racing car set: 3 in cart.")
        page.locator("#clear-cart").focus()
        # Reproduce a remote clear notification without waiting on another tab.
        page.evaluate("""() => {
            const key = 'amazon-clone-demo.cart.v1';
            localStorage.setItem(key, '{}');
            window.dispatchEvent(new StorageEvent('storage', { key, storageArea: localStorage }));
        }""")
        expect(page.locator("#clear-cart")).to_be_disabled()
        expect(page.locator("#close-cart")).to_be_focused()
        page.keyboard.press("Escape")
        page.evaluate("""() => {
            localStorage.setItem('amazon-clone-demo.cart.v1', JSON.stringify({ puzzle: 2 }));
            window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
        }""")
        expect(page.locator("#cart-count")).to_have_text("2")
        page.locator("#open-cart").click()
        page.locator("#clear-cart").click()
        expect(page.locator("#cart-dialog [role=status]")).to_have_text("Cart cleared.")
        page.keyboard.press("Escape")
        # An event can be delayed while an old cart control is still visible.
        # A quantity/remove action on a line cleared elsewhere must be a no-op.
        for label in ("Increase quantity of Mini racing car set",
                      "Decrease quantity of Mini racing car set",
                      "Remove Mini racing car set"):
            page.evaluate("localStorage.setItem('amazon-clone-demo.cart.v1', JSON.stringify({ car: 1, puzzle: 1 }))")
            page.locator("#open-cart").click()
            expect(page.get_by_role("button", name=label)).to_be_visible()
            page.evaluate("localStorage.setItem('amazon-clone-demo.cart.v1', JSON.stringify({ puzzle: 2 }))")
            page.get_by_role("button", name=label).click()
            expect(page.locator("#cart-count")).to_have_text("2")
            expect(page.locator("#subtotal")).to_have_text("$25.98")
            expect(page.get_by_role("button", name="Remove Mini racing car set")).to_have_count(0)
            expect(page.locator("#cart-dialog [role=status]")).to_have_text("Mini racing car set is no longer in the cart.")
            assert page.evaluate("JSON.parse(localStorage.getItem('amazon-clone-demo.cart.v1'))") == {"puzzle": 2}
            page.keyboard.press("Escape")
        page.get_by_role("button", name="Add Mini racing car set to cart").click()
        expect(page.locator("#cart-count")).to_have_text("3")
        page.locator("#open-cart").click()
        page.locator("#clear-cart").click()
        page.keyboard.press("Escape")

        # Quota/restricted storage should not silently lose a visible cart.
        page.evaluate("""() => {
            window.demoOriginalSetItem = Storage.prototype.setItem;
            Storage.prototype.setItem = function() { throw new Error('synthetic quota'); };
        }""")
        page.get_by_role("button", name="Add Mini racing car set to cart").click()
        expect(page.locator("#cart-storage-warning")).to_be_visible()
        expect(page.locator("#cart-count")).to_have_text("1")
        page.locator("#open-cart").click()
        expect(page.locator("#cart-modal-storage-warning")).to_be_visible()
        page.evaluate("() => { Storage.prototype.setItem = window.demoOriginalSetItem; }")
        page.get_by_role("button", name="Increase quantity of Mini racing car set").click()
        expect(page.locator("#cart-modal-storage-warning")).not_to_be_visible()
        expect(page.locator("#cart-count")).to_have_text("2")
        page.keyboard.press("Escape")
        expect(page.locator("#cart-storage-warning")).not_to_be_visible()
        page.reload()
        expect(page.locator("#cart-count")).to_have_text("2")
        page.locator("#open-cart").click()
        page.locator("#clear-cart").click()
        page.keyboard.press("Escape")

        assert not errors, errors
        assert not outside, outside
        context.close()
        print(f"PASS: {width}px responsive width, search/filter/sort, add/remove/clear, totals, reload, keyboard dialog, no third-party requests")


def run_touch(browser, url):
    """Exercise genuine Chromium touch gestures with a short and long cart."""
    for width, height in ((320, 568), (390, 780), (640, 360)):
        context = browser.new_context(viewport={"width": width, "height": height},
                                      is_mobile=True, has_touch=True, device_scale_factor=1)
        try:
            page = context.new_page()
            page.route("**/*", lambda route: route.continue_()
                       if route.request.url.startswith(url) else route.abort())
            errors = []
            outside = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.on("request", lambda request: outside.append(request.url)
                    if not request.url.startswith(url) else None)
            page.goto(url)
            expect(page.locator(".product-card")).to_have_count(12)
            page.get_by_role("button", name="Add Wireless game controller to cart").tap()
            page.locator("#open-cart").tap()
            expect(page.locator("#close-cart")).to_be_focused()
            dialog = page.locator("#cart-dialog")
            client = context.new_cdp_session(page)

            def swipe():
                # A real browser touch sequence, not programmatic scrollTop.
                x, start, end = width // 2, height - 35, 75
                client.send("Input.dispatchTouchEvent",
                            {"type": "touchStart", "touchPoints": [{"x": x, "y": start}]})
                for step in range(1, 13):
                    client.send("Input.dispatchTouchEvent",
                                {"type": "touchMove", "touchPoints":
                                 [{"x": x, "y": start + (end - start) * step / 12}]})
                    page.wait_for_timeout(15)
                client.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
                page.wait_for_timeout(450)

            baseline_y = page.evaluate("scrollY")
            assert dialog.evaluate("(node) => node.scrollHeight === node.clientHeight")
            swipe()
            assert page.evaluate("scrollY") == baseline_y, "short modal leaked a touch gesture"
            assert dialog.evaluate("(node) => node.scrollTop") == 0
            expect(dialog).to_be_visible()

            # Touch targets remain actionable, and changes persist after reload.
            page.get_by_role("button", name="Increase quantity of Wireless game controller").tap()
            expect(page.locator("#cart-count")).to_have_text("2")
            page.locator("#close-cart").tap()
            expect(dialog).not_to_be_visible()
            page.reload()
            expect(page.locator("#cart-count")).to_have_text("2")

            # A long cart still scrolls internally. At its end, a swipe must
            # not chain to the background page.
            page.evaluate("""() => {
                const ids = [...document.querySelectorAll('[data-action="add"]')].map(b => b.dataset.id);
                localStorage.setItem('amazon-clone-demo.cart.v1',
                                     JSON.stringify(Object.fromEntries(ids.map(id => [id, 1]))));
            }""")
            page.locator("#open-cart").tap()
            expect(page.locator(".cart-item")).to_have_count(12)
            baseline_y = page.evaluate("scrollY")
            assert dialog.evaluate("(node) => node.scrollHeight > node.clientHeight")
            swipe()
            assert dialog.evaluate("(node) => node.scrollTop") > 0, "long modal cannot scroll"
            assert page.evaluate("scrollY") == baseline_y
            dialog.evaluate("(node) => { node.scrollTop = node.scrollHeight; }")
            swipe()
            assert page.evaluate("scrollY") == baseline_y, "modal edge leaked a touch gesture"
            assert dialog.evaluate("(node) => node.scrollWidth <= node.clientWidth")
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")

            page.keyboard.press("Escape")
            expect(dialog).not_to_be_visible()
            expect(page.locator("#open-cart")).to_be_focused()
            assert page.evaluate("getComputedStyle(document.documentElement).overflowY") != "hidden"
            swipe()
            assert page.evaluate("scrollY") > baseline_y, "closing modal did not restore page scrolling"
            assert not errors, errors
            assert not outside, outside
            print(f"PASS: {width}x{height} real touch, modal scroll isolation, cart persistence, close focus")
        finally:
            context.close()


if __name__ == "__main__":
    with local_server() as url, sync_playwright() as playwright:
        options = {"headless": True}
        if os.environ.get("CHROME"):
            options["executable_path"] = os.environ["CHROME"]
        browser = playwright.chromium.launch(**options)
        try:
            run(browser, url)
            run_touch(browser, url)
        finally:
            browser.close()
