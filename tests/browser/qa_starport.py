"""Offline player-input test for the released Starport HTML (read-only #inspect telemetry).

python qa_starport.py GAME.html EVIDENCE_DIR [--browser-exe PATH] [--shots] [--failure]
"""

import argparse
import hashlib
import json
import math
from pathlib import Path
import re
import shutil
import tempfile
import time
from urllib.parse import urldefrag, urlsplit

from playwright.sync_api import expect, sync_playwright


def observe(pg):
    return pg.evaluate("window.starportStatus()")


def arcade(s):
    return s.get("arcade") or s


def target_list(s):
    for option in [
        s.get("targets"),
        s.get("targetList"),
        s.get("robots"),
        arcade(s).get("targets"),
    ]:
        if isinstance(option, list):
            return option
    return []


def get(s, key, default=None):
    return arcade(s).get(key, s.get(key, default))


def wait(pg, predicate, timeout=15, description="state"):
    end = time.monotonic() + timeout
    while time.monotonic() < end:
        s = observe(pg)
        if predicate(s):
            return s
        pg.wait_for_timeout(65)
    raise AssertionError(f"Timeout waiting for {description}")


def capture(pg, path):
    pg.screenshot(path=str(path), type="jpeg", quality=94, timeout=45000)


def context(browser, uri, mobile, log):
    viewport = {"width": 390, "height": 844} if mobile else {"width": 1280, "height": 720}
    ctx = browser.new_context(
        viewport=viewport,
        device_scale_factor=1,
        is_mobile=mobile,
        has_touch=mobile,
        offline=True,
        service_workers="block",
    )
    ctx.set_default_timeout(25000)

    def route(r):
        url = r.request.url
        if urldefrag(url)[0] == urldefrag(uri)[0] or urlsplit(url).scheme in (
            "blob",
            "data",
            "about",
        ):
            r.continue_()
        else:
            log["outside"].append(url[:250])
            r.abort()

    ctx.route("**/*", route)
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: log["page_errors"].append(str(e)[:650]))
    pg.on(
        "console",
        lambda m: log["console_errors"].append(m.text[:650]) if m.type == "error" else None,
    )
    pg.on("requestfailed", lambda r: log["network_errors"].append(r.url[:250]))
    pg.on("websocket", lambda ws: log["outside"].append(ws.url[:250]))
    pg.goto(uri, wait_until="load", timeout=90000)
    pg.locator("#loader").wait_for(state="hidden", timeout=90000)
    pg.wait_for_function('typeof window.starportStatus==="function"', timeout=10000)
    return ctx, pg


def open_garage(pg, ride, mobile=False):
    action = "tap" if mobile else "click"
    getattr(pg.locator("#garage"), action)()
    getattr(pg.locator(f'[data-ride="{ride}"]'), action)()
    return wait(
        pg,
        lambda s: s.get("pose", {}).get("mode") == ride or s.get("vehicle") == ride,
        10,
        "vehicle " + ride,
    )


def choose(pg, num, name):
    pg.keyboard.press(str(num))
    return wait(pg, lambda s: get(s, "equipped") == name, 7, "equipped " + name)


def vec(v):
    return [v["x"], v["y"], v["z"]] if isinstance(v, dict) else list(v[:3])


def target_pixel(pg, s, d):
    """Use the renderer's projected target when provided, otherwise project the public aim ray."""
    region = pg.locator("#islandView").bounding_box()
    w, h = region["width"], region["height"]
    ndc = d.get("ndc")
    if ndc:
        x, y = (ndc["x"], ndc["y"]) if isinstance(ndc, dict) else ndc[:2]
        return region["x"] + (x + 1) * w * 0.5, region["y"] + (1 - y) * h * 0.5
    screen = d.get("screen")
    if isinstance(screen, dict):
        return screen["x"], screen["y"]
    if isinstance(screen, (list, tuple)):
        return screen[0], screen[1]
    for fx, fy in [("sx", "sy"), ("screenX", "screenY"), ("pixelX", "pixelY")]:
        if fx in d and fy in d:
            return d[fx], d[fy]
    aim = s.get("aim", {})
    origin = vec(aim["origin"])
    f = vec(aim["direction"])
    horizontal = math.hypot(f[0], f[2]) or 1
    right = [-f[2] / horizontal, 0, f[0] / horizontal]
    up = [
        right[1] * f[2] - right[2] * f[1],
        right[2] * f[0] - right[0] * f[2],
        right[0] * f[1] - right[1] * f[0],
    ]
    delta = [v - a for v, a in zip(vec(d), origin)]
    dot = lambda x, y: sum(a * b for a, b in zip(x, y))
    depth = dot(delta, f)
    if depth <= 0.05:
        return -500, -500
    fovy = s.get("camera", {}).get("fov", s.get("fov", 62))
    tan = math.tan(math.radians(fovy) / 2)
    return region["x"] + w * 0.5 + dot(delta, right) * h / (2 * depth * tan), region[
        "y"
    ] + h * 0.5 - dot(delta, up) * h / (2 * depth * tan)


def clickable_target(pg, s):
    width, height = pg.viewport_size["width"], pg.viewport_size["height"]
    options = []
    for d in target_list(s):
        if not isinstance(d, dict) or d.get("hp", 1) <= 0 or d.get("visible") is False:
            continue
        px, py = target_pixel(pg, s, d)
        if not (5 < px < width - 5 and 5 < py < height - 5):
            continue
        clear = pg.evaluate("([x,y])=>document.elementFromPoint(x,y)?.id==='islandView'", [px, py])
        if clear:
            options.append(
                (math.hypot((px - width / 2) / width, (py - height / 2) / height), d, px, py)
            )
    return min(options, key=lambda r: r[0]) if options else None


def shoot_target(pg):
    s = observe(pg)
    opt = clickable_target(pg, s)
    if not opt:
        return None
    _, d, x, y = opt
    pg.mouse.click(x, y)
    return d["id"]


def start_round(pg):
    pg.keyboard.press("t")
    pg.locator("#panels").wait_for(state="visible")
    selectors = [
        "#startChallenge",
        '[data-action="startRound"]',
        '[data-action="startChallenge"]',
        '[data-action="beginChallenge"]',
        '[data-action="trainStart"]',
    ]
    candidate = pg.locator(",".join(selectors)).first
    if not candidate.count():
        candidate = (
            pg.locator("#panelBody button")
            .filter(has_text=re.compile("开始训练|开始挑战|开始三轮|重新挑战|进入挑战"))
            .first
        )
    candidate.click()
    return wait(
        pg, lambda s: (get(s, "challenge") or {}).get("phase") == "active", 12, "training countdown"
    )


def training(pg, log):
    start_round(pg)
    choose(pg, 1, "blaster")
    last = -1
    seen = []
    shots = 0
    end = time.monotonic() + 160
    while time.monotonic() < end:
        s = observe(pg)
        c = get(s, "challenge") or {}
        ph = c.get("phase")
        if ph in ("won", "lost"):
            break
        if ph != "active":
            pg.wait_for_timeout(140)
            continue
        if c["round"] != last:
            last = c["round"]
            seen.append(c["round"])
            print("Arcade round", last, flush=True)
        if shoot_target(pg) is None:
            # Real camera input to look for the remaining floating target.
            r = pg.locator("#islandView").bounding_box()
            x = r["x"] + r["width"] * 0.52
            y = r["y"] + r["height"] * 0.49
            pg.mouse.move(x, y)
            pg.mouse.down()
            pg.mouse.move(x + 59, y, steps=3)
            pg.mouse.up()
            pg.wait_for_timeout(220)
        else:
            shots += 1
            pg.wait_for_timeout(210)
    c = get(observe(pg), "challenge") or {}
    assert c.get("phase") == "won", str(c)
    assert seen == [1, 2, 3] and c.get("totalHits") == 12, (seen, c)
    log["training"] = {
        "rounds": seen,
        "targetCount": c["totalHits"],
        "score": c["score"],
        "best": c.get("best", get(observe(pg), "best")),
        "physicalClicks": shots,
    }


def stage_desktop(browser, url, args, log):
    ctx, pg = context(browser, url, False, log)
    try:
        if args.shots:
            capture(pg, args.out / "星港标题实机.jpg")
        pg.locator("#islandStart").click()
        pg.locator("#overlayHUD").wait_for(state="visible")
        open_garage(pg, "foot")
        choose(pg, 1, "blaster")
        before = get(observe(pg), "score", 0)
        assert shoot_target(pg)
        wait(pg, lambda s: get(s, "score", 0) > before, 6, "a normal blaster hit")
        choose(pg, 2, "shield")
        before = get(observe(pg), "score", 0)
        try:
            pg.keyboard.down("x")
            wait(pg, lambda s: bool(get(s, "guarding")), 5, "held shield")
            wait(pg, lambda s: get(s, "score", 0) > before, 13, "light orb reflection")
        finally:
            pg.keyboard.up("x")
        log["shieldReflection"] = True
        for number, name in [(3, "blade"), (4, "frost"), (5, "bow"), (6, "pulse")]:
            choose(pg, number, name)
            if name == "bow":
                pg.keyboard.down("z")
                wait(pg, lambda s: get(s, "charge", 0) > 0.75, 5, "bow charge")
                pg.keyboard.up("z")
                wait(pg, lambda s: get(s, "charge", 1) < 0.1, 5, "bow release")
                log["bowHeldAndReleased"] = True
            else:
                pg.keyboard.press("z")
                pg.wait_for_timeout(90)
        log["equipped"] = ["blaster", "shield", "blade", "frost", "bow", "pulse"]
        # A street-front prop or facade must visibly leave the world's active object registry
        # through ordinary screen clicks, independently of the training score.
        initial_active = observe(pg)["sceneCount"]
        view = pg.locator("#islandView").bounding_box()
        for ratio in (0.20, 0.80, 0.10):
            for _ in range(5):
                pg.mouse.click(view["x"] + view["width"] * ratio, view["y"] + view["height"] * 0.48)
                pg.wait_for_timeout(1380)
                if observe(pg)["sceneCount"] < initial_active:
                    break
            if observe(pg)["sceneCount"] < initial_active:
                break
        left = observe(pg)["sceneCount"]
        assert left < initial_active, (
            "Ordinary ability did not break a scenery prop",
            initial_active,
            left,
        )
        log["local_scenery_removed"] = initial_active - left
        log["vehicles"] = {}
        for ride in ("bike", "car", "plane", "foot"):
            s = open_garage(pg, ride)
            a = s["pose"]
            pg.locator("#islandView").focus()
            try:
                pg.keyboard.down("w")
                pg.wait_for_timeout(1150 if ride != "plane" else 1850)
                if ride == "plane":
                    pg.keyboard.down("Space")
                    pg.wait_for_timeout(650)
                    pg.keyboard.up("Space")
            finally:
                pg.keyboard.up("w")
            b = observe(pg)["pose"]
            travel = math.hypot(b["x"] - a["x"], b["z"] - a["z"])
            assert travel > 0.3, (ride, a, b)
            log["vehicles"][ride] = {"metres": round(travel, 2), "height": b.get("y")}
            if ride == "plane":
                assert b.get("y", 0) > 2 and not b.get("grounded", True), "Plane did not take off"
            if args.shots and ride in ("car", "plane"):
                capture(pg, args.out / f'星港{ "跑车" if ride=="car" else "飞行" }实机.jpg')
        training(pg, log)
        if args.shots:
            capture(pg, args.out / "星港挑战结算.jpg")
        if args.failure:
            pg.locator("#panelBody [data-action=startRound]").click()
            wait(
                pg,
                lambda s: (get(s, "challenge") or {}).get("phase") == "active",
                8,
                "restart after win",
            )
            lost = wait(
                pg,
                lambda s: (get(s, "challenge") or {}).get("phase") == "lost",
                75,
                "stability or time depletion",
            )
            log["loss_reason"] = get(lost, "challenge")["reason"]
            pg.locator("#panelBody [data-action=startRound]").click()
            fresh = wait(
                pg,
                lambda s: (get(s, "challenge") or {}).get("phase") == "active",
                8,
                "retry after loss",
            )
            assert get(fresh, "challenge")["hp"] == 100
            log["retry_after_loss"] = True
        log["ok"] = True
    except Exception:
        log["last_state"] = observe(pg)
        capture(pg, args.out / "desktop-failure.jpg")
        raise
    finally:
        ctx.close()


def stage_movie(browser, url, args, log, kind):
    ctx, pg = context(browser, url, False, log)
    try:
        pg.locator("#showFromHome").click()
        pg.locator("#ultAtom" if kind == "atom" else "#ultHydrogen").click()
        pg.locator("#cinema").wait_for(state="visible", timeout=20000)
        if args.shots:
            wait(
                pg,
                lambda s: (s.get("cinematic") or {}).get("time", 0)
                >= (3.1 if kind == "atom" else 4.3),
                20,
                "cinematic frame",
            )
            capture(pg, args.out / f"星港演出-{kind}.jpg")
        pg.locator("#rebuild").wait_for(state="visible", timeout=55000)
        done = observe(pg)
        assert not target_list(done), "Targets remained after clearing the field"
        assert (
            done.get("sceneCount") == 0
            and done.get("landProbe", 1) < 0
            and done.get("projectiles") == 0
        ), done
        assert (
            done.get("cinematic", {}).get("kind") == kind
            and done.get("cinematic", {}).get("ruin") == 1
        )
        log["after_clear"] = {
            k: done.get(k)
            for k in ("cinematic", "show", "world", "visibleObjects", "sceneCount")
            if k in done
        }
        pg.locator("#rebuild").click()
        pg.locator("#rebuild").wait_for(state="hidden", timeout=35000)
        back = wait(pg, lambda s: len(target_list(s)) > 0, 12, "rebuilt visible training targets")
        assert (
            back["sceneCount"] == back["total"]
            and back["landProbe"] >= 0
            and back["cinematic"]["phase"] == "idle"
        )
        log["restored_targets"] = len(target_list(back))
        log["after_rebuild"] = {
            k: back.get(k)
            for k in ("cinematic", "show", "world", "visibleObjects", "sceneCount")
            if k in back
        }
        log["ok"] = True
    except Exception:
        log["last_state"] = observe(pg)
        capture(pg, args.out / f"{kind}-failure.jpg")
        raise
    finally:
        ctx.close()


def stage_mobile(browser, url, args, log):
    ctx, pg = context(browser, url, True, log)
    try:
        pg.locator("#islandStart").tap()
        pg.locator("#overlayHUD").wait_for(state="visible")
        open_garage(pg, "foot", True)
        stick = pg.locator("#stick")
        expect(stick).to_be_visible()
        r = stick.bounding_box()
        x = r["x"] + 0.5 * r["width"]
        y = r["y"] + 0.5 * r["height"]
        client = ctx.new_cdp_session(pg)
        before = observe(pg)["pose"]
        try:
            client.send(
                "Input.dispatchTouchEvent",
                {"type": "touchStart", "touchPoints": [{"x": x, "y": y}]},
            )
            client.send(
                "Input.dispatchTouchEvent",
                {"type": "touchMove", "touchPoints": [{"x": x, "y": y - 0.32 * r["height"]}]},
            )
            pg.wait_for_timeout(1450)
        finally:
            client.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
            client.detach()
        after = observe(pg)["pose"]
        log["joystick_metres"] = round(
            math.hypot(after["x"] - before["x"], after["z"] - before["z"]), 2
        )
        assert log["joystick_metres"] > 0.6
        buttons = pg.locator("#slots button")
        assert buttons.count() == 6
        buttons.nth(5).tap()
        wait(pg, lambda s: get(s, "equipped") == "pulse", 5, "touch inventory")
        energy = get(observe(pg), "energy", 100)
        pg.locator('[data-hold="fire"]').tap()
        wait(pg, lambda s: get(s, "energy", 100) < energy - 2, 5, "touch ability activation")
        log["touch_toy"] = True
        if args.shots:
            capture(pg, args.out / "星港手机实机.jpg")
        log["ok"] = True
    finally:
        ctx.close()


def stage_campus(browser, url, args, log):
    ctx, pg = context(browser, url, False, log)
    try:
        pg.locator('#titleScreen [data-action="campus"]').click()
        pg.locator("#campusHost").wait_for(state="visible", timeout=40000)
        frame = pg.frame_locator("#campusHost iframe")
        expect(frame.locator("body")).to_be_visible(timeout=35000)
        log["embedded_title"] = frame.locator("title").text_content(timeout=20000)
        assert log["embedded_title"]
        frame.locator("#loading").wait_for(state="hidden", timeout=70000)
        frame.locator("#start").click()
        expect(frame.locator("#game")).to_have_attribute("data-mode", "play")
        pg.keyboard.press("p")
        expect(frame.locator("#photoHud")).to_be_visible()
        frame.locator("#capture").click()
        expect(frame.locator("#albumBtn")).to_contain_text("1 / 4")
        log["campus_photo"] = True
        pg.locator("#leaveCampus").click()
        pg.locator("#campusHost").wait_for(state="hidden")
        pg.locator("#islandStart").click()
        pg.locator("#overlayHUD").wait_for(state="visible")
        choose(pg, 3, "blade")
        log["ok"] = True
    finally:
        ctx.close()


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("html", type=Path)
    ap.add_argument("out", type=Path)
    ap.add_argument("--browser-exe")
    ap.add_argument("--shots", action="store_true")
    ap.add_argument("--failure", action="store_true")
    ap.add_argument("--only", choices=["desktop", "atom", "hydrogen", "mobile", "campus"])
    args = ap.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    report = {"html": args.html.name, "checks": {}}
    tests = {
        "desktop": stage_desktop,
        "atom": lambda *a: stage_movie(*a, "atom"),
        "hydrogen": lambda *a: stage_movie(*a, "hydrogen"),
        "mobile": stage_mobile,
        "campus": stage_campus,
    }
    with tempfile.TemporaryDirectory(prefix="starport-qa-") as temp, sync_playwright() as p:
        isolated = Path(temp) / args.html.name
        shutil.copyfile(args.html, isolated)
        url = isolated.as_uri() + "#inspect"
        report["sha256"] = hashlib.sha256(isolated.read_bytes()).hexdigest()
        report["bytes"] = isolated.stat().st_size
        options = (
            [{"executable_path": args.browser_exe}]
            if args.browser_exe
            else [{"channel": "chrome"}, {}, {"channel": "msedge"}]
        )
        for index, kw in enumerate(options):
            try:
                b = p.chromium.launch(headless=True, args=["--enable-unsafe-swiftshader"], **kw)
                break
            except Exception:
                if index == len(options) - 1:
                    raise
        report["browser"] = b.version
        for name, test in tests.items():
            if args.only and args.only != name:
                continue
            row = {
                "ok": False,
                "outside": [],
                "page_errors": [],
                "console_errors": [],
                "network_errors": [],
            }
            report["checks"][name] = row
            try:
                test(b, url, args, row)
                row["ok"] = row["ok"] and not any(
                    row[k] for k in ("outside", "page_errors", "console_errors", "network_errors")
                )
            except Exception as e:
                row["error"] = str(e)[:1800]
            print(
                name,
                (
                    "PASS"
                    if row["ok"]
                    else "FAIL " + str(row.get("error", "external or browser error"))[:350]
                ),
                flush=True,
            )
        b.close()
    report["ok"] = all(r["ok"] for r in report["checks"].values())
    (args.out / "qa-starport.json").write_text(
        json.dumps(report, indent=2, ensure_ascii=False), "utf8"
    )
    return 0 if report["ok"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
