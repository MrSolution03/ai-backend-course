"""Drives the running site in a real browser. Not part of pytest, because it needs Playwright.

    pip install playwright && playwright install chromium
    python tests/browser/check_site.py http://localhost:8000 [screenshot folder]

Set CHROME to use an installed browser, and AXE to a copy of axe.min.js for accessibility checks.
"""

import asyncio
import json
import os
import re
import sys
from pathlib import Path

from playwright.async_api import async_playwright, expect

BASE = sys.argv[1].rstrip("/") + "/"
SHOTS = Path(sys.argv[2]) if len(sys.argv) > 2 else None
AXE = Path(os.environ["AXE"]).read_text() if "AXE" in os.environ else None
problems: list[str] = []
EXPLANATION = "This is a long enough explanation in my own words, so that the rubric can be opened and compared."


def watch(page, label):
    page.on("pageerror", lambda e: problems.append(f"{label}: script error: {e}"))
    page.on(
        "console",
        lambda m: (
            m.type == "error"
            and "ERR_INTERNET_DISCONNECTED" not in m.text
            and problems.append(f"{label}: console: {m.text}")
        ),
    )


async def shot(page, name, full=False):
    if SHOTS:
        SHOTS.mkdir(exist_ok=True)
        await page.screenshot(path=SHOTS / f"{name}.png", full_page=full)


async def go(page, name):
    await page.goto(f"{BASE}#{name}")
    await page.wait_for_selector("main h1:not(.loading)")
    await page.wait_for_timeout(150)


async def set_code(page, code):
    await page.locator(".editor textarea").fill(code)


async def every_exercise(page, course):
    for module in course["modules"]:
        for lesson in module["lessons"]:
            await go(page, f"lesson-{lesson['id']}")
            await set_code(page, lesson["exercise"]["solution"])
            await page.get_by_role("button", name="Check my work").click()
            status = page.locator(".row [role=status]")
            await expect(status).to_have_text(
                re.compile(r"checks pass|Stopped|could not"), timeout=60_000
            )
            text = await status.inner_text()
            done, total = re.findall(r"\d+", text)[:2] if "checks" in text else (0, 1)
            if done != total:
                problems.append(
                    f"{lesson['id']}: {text} {await page.locator('.results').inner_text()}"
                )
            await page.get_by_role("button", name="Run", exact=True).click()
            await expect(status).to_have_text(
                re.compile("Finished|Stopped|could not"), timeout=60_000
            )
            if "Finished" not in await status.inner_text():
                problems.append(
                    f"{lesson['id']}: run: {await page.locator('.output').inner_text()}"
                )
    print("every exercise was solved in the browser")


async def checkpoint(page, lesson):
    """Reach one checkpoint the way a learner does, then reload."""
    await go(page, f"lesson-{lesson['id']}")
    await set_code(page, lesson["exercise"]["solution"])
    await page.get_by_role("button", name="Check my work").click()
    await expect(page.locator(".row [role=status]").first).to_have_text(
        re.compile("checks pass"), timeout=60_000
    )
    blocks = page.locator(".questions > li")
    for i, q in enumerate(lesson["checkpoint"]["questions"]):
        block = blocks.nth(i)
        wrong = (q["answer"] + 1) % len(q["options"])
        await block.locator("input").nth(wrong).check()
        await block.get_by_role("button", name="Check my answer").click()
        await expect(block.locator(".feedback")).to_contain_text("Not this one")
        await block.locator("input").nth(q["answer"]).check()
        await block.get_by_role("button", name="Check my answer").click()
        await expect(block.locator(".feedback")).to_contain_text("Right.")
    await page.get_by_label("Your explanation", exact=True).fill(EXPLANATION)
    await page.get_by_role("button", name="Compare with the rubric").click()
    assert "What is still open" in await page.locator(".cp-status").inner_text()
    for box in await page.locator(".rubric input").all():
        await box.check()
    await expect(page.locator(".cp-status")).to_contain_text("Checkpoint reached")
    await page.get_by_label("Something to remember").fill("my note")
    await expect(page.locator("#saved")).to_have_text("Saved", timeout=5000)
    await page.reload()
    await expect(page.locator(".cp-status")).to_contain_text("Checkpoint reached")
    assert await page.get_by_label("Something to remember").input_value() == "my note"
    print("checkpoint reached, saved and still there after a reload")


async def other_paths(page, course):
    await go(page, "lesson-py-errors")
    status = page.locator(".row [role=status]").first
    await set_code(page, "while True:\n    pass\n")
    await page.get_by_role("button", name="Run", exact=True).click()
    await expect(status).to_have_text("Running", timeout=60_000)
    await page.get_by_role("button", name="Stop").click()
    await expect(status).to_have_text("Stopped.")
    await set_code(page, "while True:\n    pass\n")
    await page.get_by_role("button", name="Run", exact=True).click()
    await expect(status).to_have_text(re.compile("Stopped after"), timeout=60_000)
    await set_code(page, "print('é ok')\ndef f(:\n")
    await page.get_by_role("button", name="Run", exact=True).click()
    await expect(status).to_have_text(re.compile("Stopped with an error"), timeout=60_000)
    assert "SyntaxError" in await page.locator(".output").inner_text()
    solution = page.get_by_role("button", name="Show a reference solution")
    assert await solution.is_disabled()
    for name in ("Show a nudge", "Show a stronger hint", "Show the explanation"):
        await page.get_by_role("button", name=name).click()
    await solution.click()
    await expect(page.locator(".hints")).to_contain_text("One possible solution")
    await page.get_by_role("button", name="Reset code").click()
    assert await page.locator(".editor textarea").input_value() == next(
        le["exercise"]["starter"]
        for m in course["modules"]
        for le in m["lessons"]
        if le["id"] == "py-errors"
    )
    print("endless loop, syntax error, hints, solution and reset behave")

    # Typing: indentation after a colon, Tab, and leaving with Escape then Tab.
    area = page.locator(".editor textarea")
    await area.fill("")
    await area.type("if True:\nprint(1)")
    assert await area.input_value() == "if True:\n    print(1)"
    await area.press("Escape")
    await area.press("Tab")
    assert await page.evaluate("document.activeElement.textContent") == "Run"

    await go(page, "search")
    await page.locator("input[type=search]").fill("rollback")
    await expect(page.locator(".found li").first).to_be_visible()
    await go(page, "nonsense")
    await expect(page.locator("h1")).to_have_text("This page does not exist")
    print("editor keys, search and unknown addresses behave")


async def simulations(page, course):
    for module in course["modules"]:
        for lesson in module["lessons"]:
            if not any("sim" in part for part in lesson["body"]):
                continue
            await go(page, f"lesson-{lesson['id']}")
            sim = page.locator(".sim")
            for control in await sim.locator("input[type=radio]").all():
                await control.check()
                for _ in range(7):
                    for name in ("Next step", "Next statement", "Run next line"):
                        button = sim.get_by_role("button", name=name)
                        if await button.count() and await button.is_enabled():
                            await button.click()
            for button in await sim.locator(".controls button").all():
                if await button.is_enabled():
                    await button.click()
            if not await sim.locator(".say").inner_text():
                problems.append(f"{lesson['id']}: the simulation says nothing")
            if SHOTS:
                await sim.screenshot(path=SHOTS / f"sim-{lesson['id']}.png")
    print("every simulation was operated")


async def accounts(context):
    """Work without an account, sign up, copy it over, continue on a second device, lose the network."""
    laptop, phone = await context(), await context()
    page = await laptop.new_page()
    watch(page, "laptop")
    await go(page, "lesson-py-values")
    await page.get_by_label("Something to remember").fill("written before the account")
    await go(page, "account")
    if not await page.get_by_role("heading", name="Create an account").count():
        print("accounts are off on this site, so this part was skipped")
        return
    email, password = f"browser-{os.getpid()}@example.com", "a long browser password"
    form = page.locator("form").nth(1)
    await form.get_by_label("Name").fill("Browser test")
    await form.get_by_label("Email").fill(email)
    await form.get_by_label("Password").fill(password)
    await form.get_by_role("button", name="Create account").click()
    await page.get_by_role("button", name="Copy to my account").click()
    await expect(page.locator("#saved")).to_have_text("Saved", timeout=5000)

    await go(page, "lesson-py-functions")
    await laptop.set_offline(True)
    await page.get_by_label("Something to remember").fill("written without a network")
    await expect(page.locator("#saved")).to_have_text(re.compile("Not sent yet"), timeout=5000)
    await laptop.set_offline(False)
    await expect(page.locator("#saved")).to_have_text("Saved", timeout=20_000)

    other = await phone.new_page()
    await go(other, "account")
    form = other.locator("form").nth(0)
    await form.get_by_label("Email").fill(email)
    await form.get_by_label("Password").fill("wrong")
    await form.get_by_role("button", name="Sign in").click()
    await expect(form.locator(".error")).to_contain_text("not correct")
    await form.get_by_label("Password").fill(password)
    await form.get_by_role("button", name="Sign in").click()
    await expect(other.locator("main")).to_contain_text("Signed in as")
    await go(other, "notebook")
    await expect(other.locator("main")).to_contain_text("written before the account")
    await expect(other.locator("main")).to_contain_text("written without a network")

    await go(page, "account")
    await page.get_by_text("Delete my account", exact=True).click()
    await page.locator("form").last.get_by_label("Password").fill(password)
    await page.get_by_role("button", name="Delete my account for good").click()
    await expect(page.locator("main")).to_contain_text("in this browser only")
    print("account: sign-up, copy, offline queue, second device and deletion behave")


async def accessibility(page, theme, names):
    for name in names:
        await go(page, name)
        await page.evaluate(
            "document.querySelectorAll('main details').forEach(d => (d.open = true))"
        )
        width = await page.evaluate("[document.documentElement.scrollWidth, innerWidth]")
        if width[0] > width[1]:
            problems.append(f"{name} ({theme}): page is {width[0]} wide in a window of {width[1]}")
        if AXE:
            found = await page.evaluate("async () => (await axe.run()).violations")
            for v in found:
                problems.append(
                    f"{name} ({theme}): {v['id']} {[n['html'][:90] + ' ' + n['failureSummary'][:160] for n in v['nodes'][:2]]}"
                )


async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=os.environ.get("CHROME"))

        async def context(**options):
            c = await browser.new_context(**options, bypass_csp=bool(AXE))
            if AXE:
                await c.add_init_script(AXE)
            return c

        desktop = await context(viewport={"width": 1280, "height": 900})
        page = await desktop.new_page()
        watch(page, "desktop")
        await go(page, "")
        course = json.loads(await page.evaluate("fetch('content.json').then(r => r.text())"))
        await shot(page, "dashboard")
        await checkpoint(page, course["modules"][0]["lessons"][0])
        await other_paths(page, course)
        await simulations(page, course)
        await accounts(context)
        if "QUICK" not in os.environ:
            await every_exercise(page, course)
        await go(page, "")
        await shot(page, "dashboard-used", full=True)

        everything = ["", "capstone", "prompts", "glossary", "notebook", "search", "account"]
        everything += [f"module-{m['id']}" for m in course["modules"][:2]]
        everything += [f"lesson-{le['id']}" for m in course["modules"] for le in m["lessons"]]
        everything += [f"milestone-{m['id']}" for m in course["capstone"]["milestones"][:2]]
        await accessibility(page, "light", everything)
        dark = await context(viewport={"width": 1280, "height": 900}, color_scheme="dark")
        page = await dark.new_page()
        watch(page, "dark")
        await accessibility(page, "dark", everything)
        await go(page, "lesson-http-messages")
        await shot(page, "lesson-dark", full=True)
        phone = await context(
            viewport={"width": 360, "height": 740}, has_touch=True, reduced_motion="reduce"
        )
        page = await phone.new_page()
        watch(page, "phone")
        await accessibility(page, "phone", everything)
        for name in ("", "lesson-ops-compose"):
            await go(page, name)
            await shot(page, f"phone-{name or 'dashboard'}", full=True)
        await browser.close()
    print(f"\n{len(problems)} problem(s)")
    for problem in problems:
        print("-", problem)
    sys.exit(bool(problems))


asyncio.run(main())
