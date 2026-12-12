"""Build with `pnpm build`, then run `python tests/sideworld_playwright.py`.

Requires Playwright for Python and its Chromium browser (`python -m playwright install chromium`).
"""

import argparse
from contextlib import contextmanager
import json
import os
from pathlib import Path
import re
import socket
import subprocess
from tempfile import TemporaryDirectory
from time import monotonic, sleep

from playwright.sync_api import BrowserContext, Page, expect, sync_playwright


ROOT = Path(__file__).resolve().parents[1]
CHARACTER = "Naruto Uzumaki"
HANDLE = "browser_tester"
PERSONA = "Browser Tester"
POST = "@naruto What goes into the perfect ramen broth?"


def port_is_open(port: int) -> bool:
    try:
        with socket.create_connection(("127.0.0.1", port), timeout=0.25):
            return True
    except OSError:
        return False


@contextmanager
def local_server(port: int, data: Path, live: bool):
    if not (ROOT / "dist" / "index.html").is_file():
        raise RuntimeError("Build the web app with pnpm build before running this test.")
    if port_is_open(port):
        raise RuntimeError(f"Port {port} is in use. Select another with --port.")
    env = {key: value for key, value in os.environ.items() if not key.startswith("SIDEWORLD_")}
    # Local runner loads .env.local for credentials; the browser test process
    # has not read it, so copy the two keys explicitly (never logged).
    for key in ("UNOROUTER_API_KEY", "GIPHY_API_KEY"):
        if key in os.environ:
            env[key] = os.environ[key]
    env.update(
        PORT=str(port),
        SIDEWORLD_DATA_DIR=str(data),
        SIDEWORLD_LOCAL_LIVE="true" if live else "false",
        SIDEWORLD_FLAG_SIM_ENABLED="true" if live else "false",
        SIDEWORLD_FLAG_WEB_MEDIA_ENABLED="true" if live else "false",
        SIDEWORLD_FLAG_IMAGE_GEN_ENABLED="false",
        SIDEWORLD_FLAG_MAX_DAILY_CALLS="12",
    )
    if live:
        # Load the gitignored env file if the shell has not exported the keys.
        env_file = ROOT / ".env.local"
        if env_file.is_file():
            for line in env_file.read_text(encoding="utf-8").splitlines():
                key, _, value = line.partition("=")
                key, value = key.strip(), value.strip()
                if key in ("UNOROUTER_API_KEY", "GIPHY_API_KEY") and value and key not in env:
                    env[key] = value
        for key in ("SIDEWORLD_FLAG_PROVIDER_TERMS_REVIEWED", "SIDEWORLD_FLAG_ALLOW_PAID_MODELS"):
            if key in os.environ:
                env[key] = os.environ[key]
    run_local = """
        const fetchOriginal = globalThis.fetch;
        globalThis.fetch = async (input, options) => {
            const origin = new URL(input).origin;
            if (process.env.SIDEWORLD_LOCAL_LIVE === 'true' && (origin === 'https://api.unorouter.com' || origin === 'https://api.giphy.com'))
                return fetchOriginal(input, options);
            throw new Error('Outbound fetch blocked in browser test');
        };
        await import('./scripts/local.mjs');
    """
    log_path = data / "server.log"
    with log_path.open("wb") as log, subprocess.Popen(
        ["node", "--experimental-transform-types", "--input-type=module", "--eval", run_local],
        cwd=ROOT,
        env=env,
        stdout=log,
        stderr=subprocess.STDOUT,
    ) as server:
        try:
            deadline = monotonic() + 15
            while not port_is_open(port):
                if server.poll() is not None or monotonic() >= deadline:
                    raise RuntimeError(f"The local fixture runner failed to listen on port {port}.")
                sleep(0.1)
            yield f"http://127.0.0.1:{port}", (data / "local-auth-token").read_text().strip()
        except Exception:
            print(log_path.read_text(encoding="utf-8", errors="replace"), flush=True)
            raise
        finally:
            server.terminate()
            try:
                server.wait(timeout=5)
            except subprocess.TimeoutExpired:
                server.kill()
                server.wait()
            # node:sqlite keeps the file handle until the child's exit hook runs;
            # a brief pause avoids the Windows PermissionError during cleanup.
            sleep(1.0)


def browser_page(context: BrowserContext, origin: str) -> Page:
    context.route(
        "**/*",
        lambda route: route.continue_() if route.request.url.startswith(origin + "/") or ".giphy.com/" in route.request.url else route.abort(),
    )
    return context.new_page()


def main_view(page: Page):
    return page.get_by_role("main")


def primary_navigation(page: Page):
    return page.get_by_role("navigation", name="Primary navigation")


def public_feed(page: Page, origin: str) -> None:
    page.goto(origin + "/")
    try:
        page.wait_for_load_state("networkidle", timeout=15_000)
    except Exception:
        # Animated GIFs keep connections busy on slow runs; visible content is
        # what matters, so fall through to the content assertions.
        pass
    main = main_view(page)
    expect(main.get_by_role("heading", name="Home", exact=True)).to_be_visible()
    first_post = main.get_by_role("article").first
    expect(first_post).to_be_visible()
    image = first_post.locator(".embedded-media img")
    expect(image).to_be_visible()
    page.wait_for_function("img => img.complete && img.naturalWidth > 0", arg=image.element_handle(), timeout=30_000)
    (ROOT / ".artifacts").mkdir(exist_ok=True)
    page.screenshot(path=str(ROOT / ".artifacts" / "final-desktop-feed.png"), full_page=True)
    first_post.get_by_role("link", name=re.compile(r"^Replies \(\d+\)$")).click()
    expect(main.get_by_role("heading", name="Conversation", exact=True)).to_be_visible()
    page.screenshot(path=str(ROOT / ".artifacts" / "final-desktop-thread.png"), full_page=True)
    expect(main.get_by_role("button", name="Sign in to reply")).to_be_visible()
    expect(main.get_by_role("alert")).to_have_count(0)
    primary_navigation(page).get_by_role("link", name="Home", exact=True).click()
    print("Public feed and conversation passed.", flush=True)


def onboard(page: Page, origin: str, token: str) -> None:
    main = main_view(page)
    main.get_by_role("button", name="Sign in to post").click()
    dialog = page.get_by_role("dialog", name="Sign in to Sideworld")
    dialog.get_by_label("Local account").fill(HANDLE)
    dialog.get_by_label("Local sign-in token").fill(token)
    dialog.get_by_role("button", name="Sign in locally").click()
    expect(main.get_by_role("heading", name="Create your persona")).to_be_visible()
    main.get_by_label("Display name").fill(PERSONA)
    main.get_by_label("Handle", exact=True).fill(HANDLE)
    main.get_by_role("button", name="Continue").click()
    expect(main.get_by_role("heading", name="Choose what to share")).to_be_visible()
    main.get_by_role("button", name="Continue").click()
    main.get_by_role("checkbox", name=re.compile("18 or older")).check()
    main.get_by_role("checkbox", name=re.compile("I accept the terms")).check()
    ai_consent = main.get_by_role("checkbox", name=re.compile("Let AI characters respond"))
    expect(ai_consent).not_to_be_checked()
    ai_consent.check()
    main.get_by_role("button", name="Create persona").click()
    expect(page).to_have_url(origin + "/")
    expect(main.get_by_role("textbox", name="Write a post")).to_be_visible()
    print("Local sign-in and persona onboarding with AI consent passed.", flush=True)


def post_and_notification(page: Page, origin: str, live: bool) -> str:
    main = main_view(page)
    composer = main.locator("form.composer")
    composer.get_by_role("textbox", name="Write a post").fill(POST)
    composer.get_by_role("button", name="GIF", exact=True).click()
    picker = composer.locator(".media-picker")
    expect(picker.locator(".media-grid button").first).to_be_visible()
    picker.locator(".media-grid button").first.click()
    expect(composer.locator(".attachment-draft")).to_be_visible()
    composer.get_by_role("button", name="Post", exact=True).click()
    expect(page.get_by_text("Posted. An AI reply is queued.", exact=True)).to_be_visible()
    post = main.get_by_role("article").filter(has_text=POST)
    expect(post.get_by_role("link", name=PERSONA, exact=True)).to_be_visible()
    expect(post.locator(".post-body").get_by_role("link", name="@naruto")).to_have_attribute(
        "href", "/u/naruto"
    )
    post.get_by_role("link", name=re.compile(r"^Replies \(\d+\)$")).click()
    expect(main.get_by_role("heading", name="Conversation", exact=True)).to_be_visible()
    parent_path = page.url.removeprefix(origin)
    reply = main.get_by_role("article").filter(
        has=page.get_by_role("link", name=CHARACTER, exact=True)
    )
    # The node fixture scheduler runs every 15 seconds and the thread polls every 8.
    expect(reply.locator(".post-body")).to_have_text(re.compile(r"\S"), timeout=210_000 if live else 40_000)
    expect(reply.get_by_role("link", name="parent post")).to_have_attribute("href", parent_path)
    reply_path = reply.locator(".post-time").get_attribute("href")
    assert reply_path and reply_path.startswith("/p/") and reply_path != parent_path

    activity = primary_navigation(page).get_by_role("link", name="Activity", exact=True)
    activity.click()
    expect(main.get_by_role("heading", name="Notifications", exact=True)).to_be_visible()
    notice = main.get_by_role("link", name=re.compile(CHARACTER + " replied to a post"))
    expect(notice).to_have_attribute("href", reply_path)
    notice.click()
    expect(page).to_have_url(origin + reply_path)
    expect(main.locator("article.post-detail").get_by_role("link", name=CHARACTER, exact=True)).to_be_visible()
    expect(main.get_by_role("article").filter(has_text=POST)).to_be_visible()
    print("Published the mention, received the character reply, and opened it from Activity.", flush=True)
    return reply_path


def cards(page: Page, origin: str, data: Path) -> None:
    main = main_view(page)
    page.goto(origin + "/u/naruto")
    expect(main.get_by_role("heading", name=CHARACTER, level=1)).to_be_visible()
    page.screenshot(path=str(ROOT / ".artifacts" / "final-character-profile.png"), full_page=True)
    with page.expect_download() as result:
        main.get_by_role("button", name="Card JSON", exact=True).click()
    json_path = data / "export.json"
    result.value.save_as(json_path)
    exported = json.loads(json_path.read_text(encoding="utf-8"))
    assert exported["spec"] == "chara_card_v2" and exported["data"]["name"] == CHARACTER

    with page.expect_download() as result:
        main.get_by_role("button", name="Card PNG", exact=True).click()
    png_path = data / "export.png"
    result.value.save_as(png_path)
    png = png_path.read_bytes()
    assert png.startswith(b"\x89PNG\r\n\x1a\n") and b"tEXtchara\0" in png

    main.get_by_role("button", name="Copy for Janitor").click()
    dialog = page.get_by_role("dialog", name="Copy for Janitor")
    expect(dialog.get_by_text(CHARACTER, exact=True)).to_be_visible()
    dialog.get_by_role("button", name="Close dialog").click()
    expect(dialog).not_to_be_visible()

    primary_navigation(page).get_by_role("link", name="My characters").click()
    main.get_by_role("link", name="New character").click()
    expect(main.get_by_role("heading", name="Create character")).to_be_visible()
    main.get_by_label("Import file").set_input_files(png_path)
    expect(main.get_by_label("Display name")).to_have_value(CHARACTER)
    expect(main.get_by_role("textbox", name="Description", exact=True)).to_have_value(
        exported["data"]["description"]
    )
    main.get_by_role("button", name="Profile preview").click()
    preview = page.get_by_role("dialog", name="Profile preview")
    expect(preview.get_by_text(CHARACTER, exact=True)).to_be_visible()
    print("CCv2 JSON and PNG exports, Janitor fields, and PNG reimport preview passed.", flush=True)


def mobile_journey(page: Page, origin: str, reply_path: str) -> None:
    page.goto(origin + "/")
    try:
        page.wait_for_load_state("networkidle", timeout=15_000)
    except Exception:
        pass
    main = main_view(page)
    expect(main.get_by_role("link", name="My profile")).to_have_attribute("href", "/u/" + HANDLE)
    assert page.evaluate("document.documentElement.scrollWidth === document.documentElement.clientWidth")
    page.screenshot(path=str(ROOT / ".artifacts" / "final-mobile-feed.png"), full_page=True)
    mobile_nav = page.get_by_role("navigation", name="Mobile navigation")
    expect(mobile_nav).to_be_visible()
    expect(primary_navigation(page)).not_to_be_visible()
    mobile_nav.get_by_role("button", name="New post").click()
    dialog = page.get_by_role("dialog", name="New post")
    expect(dialog.get_by_role("textbox", name="Write a post")).to_be_visible()
    dialog.get_by_role("button", name="Close dialog").click()
    expect(dialog).not_to_be_visible()
    activity = mobile_nav.get_by_role("link", name="Activity", exact=True)
    activity.click()
    expect(activity).to_have_attribute("aria-current", "page")
    expect(main.get_by_role("heading", name="Notifications", exact=True)).to_be_visible()
    expect(main.get_by_role("link", name=re.compile(CHARACTER + " replied to a post"))).to_have_attribute(
        "href", reply_path
    )
    mobile_nav.get_by_role("link", name="Chats", exact=True).click()
    expect(main.get_by_role("heading", name="Messages", exact=True)).to_be_visible()
    print("Signed-in mobile navigation, composer, activity and chats passed.", flush=True)


def verify_live(page: Page, origin: str, data: Path, reply_path: str) -> None:
    import sqlite3

    reply_id = reply_path.split('/')[-1]
    deadline = monotonic() + 210
    with sqlite3.connect(data / 'development.sqlite') as db:
        reaction = db.execute("""SELECT i.model FROM posts p JOIN jobs j ON j.id=substr(p.action_key,7,36)
            JOIN inference_runs i ON i.id=j.result
            WHERE p.id=? AND p.source='simulation' AND j.kind='react' AND i.status='succeeded'
              AND i.model<>'sideworld-fixture' AND i.provider_id IS NOT NULL""", (reply_id,)).fetchone()
        assert reaction, 'The visible reply is not backed by a successful provider run.'
        print('Verified live reply model:', reaction[0], flush=True)
        world = None
        while monotonic() < deadline:
            world = db.execute("""SELECT p.id,i.model FROM jobs j JOIN inference_runs i ON i.id=j.result
                JOIN posts p ON p.action_key=('world:'||j.id||':'||j.actor_id) JOIN ticks t ON t.id=j.subject
                JOIN actor_life_events l ON l.tick_id=t.id AND l.actor_id=j.actor_id
                WHERE j.kind='world' AND j.status='succeeded' AND i.status='succeeded' AND i.provider_id IS NOT NULL
                  AND p.source='simulation' AND l.origin='model' AND t.status='complete' LIMIT 1""").fetchone()
            if world:
                break
            sleep(2)
        assert world, 'No completed world tick backed by a live provider run.'
    page.goto(origin + '/')
    expect(main_view(page).locator(f'article a[href="/p/{world[0]}"]').first).to_be_visible()
    print('Verified rendered autonomous post model:', world[1], flush=True)


def main() -> None:
    parser = argparse.ArgumentParser(description="Run the Sideworld browser smoke test (fixture by default).")
    parser.add_argument("--port", type=int, default=8907, help="loopback port for the isolated local runner")
    parser.add_argument("--live", action="store_true", help="use UnoRouter on synthetic data; may incur charges if paid models are enabled")
    args = parser.parse_args()
    if not 1 <= args.port <= 65535:
        parser.error("--port must be between 1 and 65535")
    with TemporaryDirectory(prefix="sideworld-playwright-") as directory:
        data = Path(directory)
        with local_server(args.port, data, args.live) as (origin, token), sync_playwright() as playwright:
            with playwright.chromium.launch(headless=True) as browser:
                desktop = browser.new_context(viewport={"width": 1360, "height": 900}, service_workers="block")
                page = browser_page(desktop, origin)
                public_feed(page, origin)
                onboard(page, origin, token)
                reply_path = post_and_notification(page, origin, args.live)
                if args.live:
                    verify_live(page, origin, data, reply_path)
                cards(page, origin, data)

                mobile = browser.new_context(
                    **playwright.devices["Pixel 5"], storage_state=desktop.storage_state(), service_workers="block"
                )
                mobile_journey(browser_page(mobile, origin), origin, reply_path)
                mobile.close()
                desktop.close()


if __name__ == "__main__":
    main()
