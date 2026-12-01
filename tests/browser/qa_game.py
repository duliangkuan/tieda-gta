"""Test an isolated offline campus-game HTML using normal browser keyboard, pointer and touch events.

python qa_game.py GAME.html EVIDENCE_DIR [--quick] [--browser-exe ...] [--shots]
Only #inspect's read-only camera/pose/route telemetry is used. No game state is injected.
"""

import argparse
import base64
import hashlib
from io import BytesIO
import json
import math
from pathlib import Path
import shutil
import tempfile
import time
from urllib.parse import urldefrag, urlsplit

from PIL import Image, ImageStat
from playwright.sync_api import sync_playwright, expect


def wrap(yaw):
    return math.atan2(math.sin(yaw), math.cos(yaw))


def state(page):
    return page.evaluate("window.campusStatus()")


def wait(page, test, timeout=22000):
    page.wait_for_function(
        "()=>{const s=window.campusStatus();return (" + test + ")}", timeout=timeout, polling=75
    )


def snapshot(page, dest):
    page.screenshot(path=str(dest), type="jpeg", quality=94, timeout=45000)


def drag(page, yaw, pitch=0, photo=False):
    gain = 0.0024 if photo else 0.0046
    dx = yaw / gain
    dy = -pitch / gain
    # The middle of the scene remains available in both HUD modes.
    r = page.locator("#screen").bounding_box()
    cx = r["x"] + r["width"] * 0.50
    cy = r["y"] + r["height"] * 0.49
    n = max(
        1,
        math.ceil(abs(dx) / min(240, r["width"] * 0.32)),
        math.ceil(abs(dy) / min(145, r["height"] * 0.26)),
    )
    for _ in range(n):
        page.mouse.move(cx, cy)
        page.mouse.down()
        page.mouse.move(cx + dx / n, cy + dy / n, steps=2)
        page.mouse.up()


def aim(page):
    for attempt in range(7):
        s = state(page)
        t = s["target"]
        p = s["pose"]
        c = s["camera"]
        f = s["frame"]
        if f and f.get("ok") and f.get("score", 0) >= 94:
            return f
        dx = t["x"] - c["x"]
        dy = t["y"] + c["z"]
        d = math.hypot(dx, dy)
        desired = math.atan2(dx, dy)
        elevation = math.atan2(t["height"] - c["y"], d)
        drag(page, wrap(desired - p["yaw"]), elevation - p.get("pitch", 0), True)
        page.wait_for_timeout(110)
    f = state(page)["frame"]
    if not f or not f["ok"]:
        raise AssertionError(
            "Could not frame photograph: " + json.dumps(f, ensure_ascii=False)[:450]
        )
    return f


def enter_frame(page):
    page.keyboard.press("p")
    wait(page, "s.photo && s.frame !== null")


def shutter(page, expected, evidence, click=False, photo_path=None):
    enter_frame(page)
    f = aim(page)
    if photo_path:
        snapshot(page, photo_path)
    if click:
        page.locator("#capture").click()
    else:
        page.keyboard.press("Space")
    wait(page, f"s.photos.includes({json.dumps(expected)}) && !s.photo", 10000)
    evidence.append(
        {
            "id": expected,
            "score": f["score"],
            "distance": round(f["distance"], 2),
            "center": f.get("center"),
            "input": "click" if click else "Space",
        }
    )


def follow_waypoint(page, goal, indoor):
    s = state(page)
    p = s["pose"]
    x, y = goal
    dx = x - p["x"]
    dy = y - p["y"]
    d = math.hypot(dx, dy)
    if d < (0.38 if indoor else 0.82):
        return
    yaw = math.atan2(dx, dy)
    drag(page, wrap(yaw - p["yaw"]))
    sx, sy = p["x"], p["y"]
    ux, uy = dx / d, dy / d
    tolerance = 0.25 if indoor else 0.58
    slow = indoor or d < 4.8
    try:
        if not slow:
            page.keyboard.down("Shift")
        page.keyboard.down("w")
        page.wait_for_function(
            """([sx,sy,ux,uy,d,tol,x,y])=>{
          const p=campusStatus().pose;return Math.hypot(p.x-x,p.y-y)<tol || (p.x-sx)*ux+(p.y-sy)*uy>=d-tol*.4
        }""",
            arg=[sx, sy, ux, uy, d, tolerance, x, y],
            timeout=int(2800 + d * (700 if indoor else 470)),
            polling=40,
        )
    finally:
        page.keyboard.up("w")
        page.keyboard.up("Shift")
    if not indoor:
        page.wait_for_timeout(100)


def follow_target(page, expected, log):
    last_error = ""
    travelled = 0
    for trial in range(4):
        page.wait_for_timeout(400)
        s = state(page)
        t = s["target"]
        p = s["pose"]
        if t is None:
            raise AssertionError("Mission target disappeared")
        assert t["id"] == expected, (expected, t["id"])
        if t["kind"] == "entry" and p.get("nearbyUid") == t.get("buildingUid"):
            return
        st = t.get("stand") or t
        distance = math.hypot(p["x"] - st["x"], p["y"] - st["y"])
        if distance < (0.83 if p["mode"] == "indoor" else 1.55):
            return
        points = s.get("route") or []
        if len(points) < 2:
            # The player may stand within a body's clearance margin after crossing a door.
            if trial == 0 and p["mode"] == "indoor":
                page.keyboard.down("w")
                page.wait_for_timeout(180)
                page.keyboard.up("w")
                continue
            raise AssertionError(
                "No public route from " + str((p["x"], p["y"])) + " to " + expected
            )
        try:
            for wp in points[1:]:
                before = state(page)["pose"]
                follow_waypoint(page, wp, p["mode"] == "indoor")
                after = state(page)["pose"]
                travelled += math.hypot(after["x"] - before["x"], after["y"] - before["y"])
            log.append(
                {
                    "target": expected,
                    "route_m": round(travelled, 1),
                    "waypoints": len(points),
                    "mode": p["mode"],
                }
            )
        except Exception as e:
            last_error = str(e)
            if trial == 3:
                raise
    s = state(page)
    target = s["target"]
    p = s["pose"]
    st = target.get("stand") or target
    assert math.hypot(p["x"] - st["x"], p["y"] - st["y"]) < 2.1, (expected, p, last_error)


def album_pixels(page):
    cards = page.locator("#content .card:enabled img")
    count = cards.count()
    digests = []
    for i in range(count):
        src = cards.nth(i).get_attribute("src")
        if not src or not src.startswith("data:image/"):
            raise AssertionError("Album photo is not a saved local image")
        data = base64.b64decode(src.split(",", 1)[1])
        im = Image.open(BytesIO(data)).convert("RGB")
        assert min(im.size) > 125 and max(ImageStat.Stat(im).stddev) > 4, (
            "blank or undersized album photo",
            im.size,
        )
        digests.append(hashlib.sha256(data).hexdigest())
    assert len(set(digests)) == len(digests), "Same image repeated in multiple photo slots"
    return digests


def pedal_circuit(page,report):
    pressed=set();visited=[];old_index=-1;way=1;path=[];previous_yaw=None;clock=time.monotonic();deadline=clock+180
    def keys(wanted):
        wanted=set(wanted)
        for key in pressed-wanted:page.keyboard.up(key)
        for key in wanted-pressed:page.keyboard.down(key)
        pressed.clear();pressed.update(wanted)
    try:
        while time.monotonic()<deadline:
            s=state(page);race=s['race']
            if not race:break
            p=s['pose'];index=race['index'];now=time.monotonic();dt=max(.04,min(.27,now-clock));clock=now
            if old_index!=index:
                current=s['target'];candidate=s['route'] or []
                if not current or current['id']!='race-'+str(index+1) or len(candidate)<2:
                    keys([]);page.wait_for_timeout(60);continue
                path=candidate;way=1;old_index=index;visited.append(current['name'])
            while way<len(path)-1 and math.hypot(path[way][0]-p['x'],path[way][1]-p['y'])<6:way+=1
            dx,dy=path[way][0]-p['x'],path[way][1]-p['y'];dr=0 if previous_yaw is None else wrap(p['yaw']-previous_yaw)/dt;previous_yaw=p['yaw']
            error=wrap(math.atan2(dx,dy)-p['yaw'])-.16*dr;cruise=3.9 if abs(error)>.65 else 8.0
            if way==len(path)-1 and math.hypot(dx,dy)<15:cruise=min(cruise,6)
            k=['Shift'];v=p['speed']
            if v<cruise:k.append('w')
            if v>cruise+1.4:k.append('s')
            if error<-.045:k.append('a')
            if error>.045:k.append('d')
            keys(k);page.wait_for_timeout(72)
    finally:keys([])
    wait(page,"!s.race && s.overlay==='result'",7000);body=page.locator('#content').inner_text()
    if len(visited)!=5 or not any(t in body for t in ('个人纪录','完成沁园环线')):raise AssertionError('Race did not finish: '+body[:220]+str(visited))
    report['full_race']={'checkpoints':visited,'result':body[:180]};page.keyboard.press('Escape');wait(page,'!s.overlay')


def race_smoke(page, r, full=False):
    if state(page)["overlay"]:
        page.keyboard.press("Escape")
        wait(page, "!s.overlay")
    saved = list(state(page)["photos"])
    page.keyboard.press("Escape")
    wait(page, "s.overlay==='pause'")
    page.locator("#content [data-do=race]").click()
    wait(page, "s.overlay==='race'")
    page.locator("#content [data-do=beginRace]").click()
    wait(page, "s.race && s.race.phase==='countdown'")
    start = state(page)["pose"]
    wait(page, "s.race && s.race.phase==='running'", 12000)
    if full:
        pedal_circuit(page,r);assert state(page)['photos']==saved;return
    try:
        page.keyboard.down("Shift")
        page.keyboard.down("w")
        wait(page, "s.race && s.race.index>=1", 24000)
    finally:
        page.keyboard.up("w")
        page.keyboard.up("Shift")
    s = state(page)
    r["race_checkpoint"] = {
        "passed": s["race"]["index"],
        "elapsed": round(s["race"]["elapsed"], 2),
        "metres": round(math.hypot(s["pose"]["x"] - start["x"], s["pose"]["y"] - start["y"]), 2),
    }
    page.keyboard.press("Escape")
    wait(page, "s.overlay==='pause'")
    page.locator("#content [data-do=race]").click()
    page.locator("#content [data-do=endRace]").click()
    wait(page, "!s.overlay && !s.race")
    assert state(page)["photos"] == saved


def make_context(browser, url, mobile, out):
    vp = {"width": 390, "height": 844} if mobile else {"width": 1280, "height": 720}
    ctx = browser.new_context(
        viewport=vp,
        device_scale_factor=1,
        is_mobile=mobile,
        has_touch=mobile,
        offline=True,
        service_workers="block",
    )
    ctx.set_default_timeout(25000)

    def guard(route):
        u = route.request.url
        if urldefrag(u)[0] == urldefrag(url)[0] or urlsplit(u).scheme in ("blob", "data", "about"):
            route.continue_()
        else:
            out["outside"].append(u[:250])
            route.abort()

    ctx.route("**/*", guard)
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: out["pageErrors"].append(str(e)[:500]))
    pg.on(
        "console",
        lambda msg: out["consoleErrors"].append(msg.text[:500]) if msg.type == "error" else None,
    )
    pg.on("requestfailed", lambda r: out["failed"].append(r.url[:250]))
    pg.on("websocket", lambda ws: out["outside"].append(ws.url[:250]))
    pg.goto(url, wait_until="load", timeout=90000)
    pg.locator("#loading").wait_for(state="hidden", timeout=85000)
    pg.wait_for_function('typeof window.campusStatus==="function"', timeout=15000)
    assert state(pg)["mode"] == "home"
    return ctx, pg


def desktop(browser, url, args, report):
    r = report["desktop"]
    ctx, page = make_context(browser, url, False, r)
    try:
        if args.shots:
            snapshot(page, args.out / "游戏首页.jpg")
        page.locator("#start").click()
        wait(page, "s.mode==='play' && s.started && !!s.target")
        assert state(page)["stage"] == 0
        shutter(page, "gate", r["photos"], True)
        print("Desk: first photo saved", flush=True)
        page.keyboard.press("Tab")
        wait(page, "s.overlay==='album'")
        assert len(album_pixels(page)) == 1
        page.locator("#content .card:enabled").first.click()
        wait(page, "s.overlay==='detail'")
        expect(page.locator(".hero-photo")).to_be_visible()
        page.keyboard.press("Escape")
        wait(page, "!s.overlay")
        page.keyboard.press("b")
        wait(page, "s.pose.mode==='bike'")
        s0 = state(page)["pose"]
        try:
            page.keyboard.down("w")
            wait(page, "s.pose.speed>1.5")
            page.wait_for_timeout(850)
        finally:
            page.keyboard.up("w")
        s1 = state(page)["pose"]
        r["bike_test"] = {
            "metres": round(math.hypot(s1["x"] - s0["x"], s1["y"] - s0["y"]), 2),
            "speed": s1["speed"],
        }
        assert r["bike_test"]["metres"] > 0.65
        if args.shots:
            snapshot(page, args.out / "校园骑行实机.jpg")
        page.keyboard.press("b")
        wait(page, "s.pose.mode==='walk'")
        page.keyboard.press("m")
        wait(page, "s.overlay==='map'")
        r["map"] = page.locator("#panelTitle").inner_text()
        if args.shots:
            snapshot(page,args.out/'校园地图实机.jpg')
        page.keyboard.press("Escape")
        wait(page, "!s.overlay")
        page.keyboard.press("Escape")
        wait(page, "s.overlay==='pause'")
        a = state(page)["pose"]
        page.keyboard.down("w")
        page.wait_for_timeout(400)
        page.keyboard.up("w")
        b = state(page)["pose"]
        assert math.dist((a["x"], a["y"]), (b["x"], b["y"])) < 0.01
        page.keyboard.press("Escape")
        wait(page, "!s.overlay")
        if not args.quick:
            follow_target(page, "clock", r["routes"])
            shutter(
                page,
                "clock",
                r["photos"],
                photo_path=args.out / "沁园取景实机.jpg" if args.shots else None,
            )
            print("Desk: clock album entry", flush=True)
            follow_target(page, "entry-library", r["routes"])
            page.keyboard.press("f")
            wait(page, "s.pose.mode==='indoor' && !s.loadingInterior")
            if state(page)["pose"].get("zone") != "室内":
                try:
                    page.keyboard.down("w")
                    wait(page, "s.pose.zone==='室内'", 12000)
                    page.wait_for_timeout(330)
                finally:
                    page.keyboard.up("w")
            wait(page, "s.target && s.target.id==='library'")
            follow_target(page, "library", r["routes"])
            shutter(
                page,
                "library",
                r["photos"],
                photo_path=args.out / "馆内取景实机.jpg" if args.shots else None,
            )
            print("Desk: indoor shelf album entry", flush=True)
            page.keyboard.press("f")
            wait(page, "s.pose.mode==='walk' && !s.loadingInterior")
            wait(page, "s.target && s.target.id==='arch'")
            follow_target(page, "arch", r["routes"])
            shutter(
                page,
                "arch",
                r["photos"],
                photo_path=args.out / "春晖取景实机.jpg" if args.shots else None,
            )
            print("Desk: arch album entry", flush=True)
            wait(page, "s.overlay==='complete' || s.overlay==='album'", 8000)
            im = album_pixels(page)
            assert len(im) == 4
            r["album_sha256"] = im
            if args.shots:
                snapshot(page, args.out / "四站实拍相簿.jpg")
            page.reload(wait_until="load")
            page.locator("#loading").wait_for(state="hidden", timeout=85000)
            page.locator("#start").click()
            wait(page, "s.stage===4 && s.started")
            page.locator("#albumBtn").click()
            wait(page, "s.overlay==='album'")
            assert album_pixels(page) == im
            r["persisted_on_reload"] = True
        race_smoke(page, r,args.race_full)
        r["ok"] = not any(r[k] for k in ("outside", "failed", "pageErrors", "consoleErrors"))
    except Exception:
        try:
            r["last_state"] = {
                k: v
                for k, v in state(page).items()
                if k in ("mode", "stage", "photo", "overlay", "target", "pose", "frame")
            }
            snapshot(page, args.out / "desktop-failure.jpg")
        except Exception:
            pass
        raise
    finally:
        ctx.close()


def mobile(browser, url, args, report):
    r = report["mobile"]
    ctx, page = make_context(browser, url, True, r)
    try:
        page.locator("#start").tap()
        wait(page, "s.mode==='play'")
        joystick = page.locator("#joystick")
        expect(joystick).to_be_visible()
        rect = joystick.bounding_box()
        cx = rect["x"] + rect["width"] / 2
        cy = rect["y"] + rect["height"] / 2
        before = state(page)["pose"]
        cdp = ctx.new_cdp_session(page)
        try:
            cdp.send(
                "Input.dispatchTouchEvent",
                {"type": "touchStart", "touchPoints": [{"x": cx, "y": cy}]},
            )
            cdp.send(
                "Input.dispatchTouchEvent",
                {"type": "touchMove", "touchPoints": [{"x": cx, "y": cy - rect["height"] * 0.33}]},
            )
            page.wait_for_timeout(1450)
        finally:
            cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
            cdp.detach()
        after = state(page)["pose"]
        r["joystick_metres"] = round(
            math.hypot(after["x"] - before["x"], after["y"] - before["y"]), 2
        )
        assert r["joystick_metres"] > 0.5
        if args.shots:
            page.wait_for_timeout(2200)
            snapshot(page, args.out / "手机游戏实机.jpg")
        page.locator('#touchUI .touch-photo').tap();wait(page,'s.photo && s.frame !== null');scene=state(page)
        if not scene['frame']['ok']:
            p,c,t=scene['pose'],scene['camera'],scene['target'];dx=t['x']-c['x'];dy=t['y']+c['z']
            turn=wrap(math.atan2(dx,dy)-p['yaw'])/.0024
            tilt=-(math.atan2(t['height']-c['y'],math.hypot(dx,dy))-p.get('pitch',0))/.0024
            count=max(1,math.ceil(abs(turn)/85),math.ceil(abs(tilt)/100));client=ctx.new_cdp_session(page)
            try:
                for _ in range(count):
                    client.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':230,'y':385}]})
                    client.send('Input.dispatchTouchEvent',{'type':'touchMove','touchPoints':[{'x':230+turn/count,'y':385+tilt/count}]})
                    client.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
            finally:client.detach()
        wait(page,'s.frame && s.frame.ok');page.locator('#capture').tap();wait(page,"s.photos.includes('gate') && !s.photo");r['touch_shutter']=True
        r["ok"] = not any(r[k] for k in ("outside", "failed", "pageErrors", "consoleErrors"))
    finally:
        ctx.close()


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("html", type=Path)
    ap.add_argument("out", type=Path)
    ap.add_argument("--quick", action="store_true")
    ap.add_argument('--race-full',action='store_true',help='ride the whole timed circuit through the browser')
    ap.add_argument("--browser-exe")
    ap.add_argument("--shots", action="store_true")
    args = ap.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    report = {
        "html": args.html.name,
        "bytes": args.html.stat().st_size,
        "quick": args.quick,
        "desktop": {
            "ok": False,
            "outside": [],
            "failed": [],
            "pageErrors": [],
            "consoleErrors": [],
            "photos": [],
            "routes": [],
        },
        "mobile": {"ok": False, "outside": [], "failed": [], "pageErrors": [], "consoleErrors": []},
    }
    with tempfile.TemporaryDirectory(prefix="campus-game-qa-") as root, sync_playwright() as p:
        isolated = Path(root) / args.html.name
        shutil.copyfile(args.html, isolated)
        report['sha256']=hashlib.sha256(isolated.read_bytes()).hexdigest()
        url = isolated.as_uri() + "#inspect"
        choices = (
            [{"executable_path": args.browser_exe}]
            if args.browser_exe
            else [{"channel": "chrome"}, {}, {"channel": "msedge"}]
        )
        for i, k in enumerate(choices):
            try:
                browser = p.chromium.launch(
                    headless=True, args=["--enable-unsafe-swiftshader"], **k
                )
                break
            except Exception:
                if i == len(choices) - 1:
                    raise
        report["browser"] = browser.version
        for name, test in [("desktop", desktop), ("mobile", mobile)]:
            try:
                test(browser, url, args, report)
            except Exception as e:
                report[name]["error"] = str(e)[:1800]
                print(name, "FAIL", str(e)[:550], flush=True)
        browser.close()
    report["success"] = report["desktop"]["ok"] and report["mobile"]["ok"]
    (args.out / "qa-game.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), "utf8")
    print(json.dumps(report, ensure_ascii=True)[:4500], flush=True)
    return 0 if report["success"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
