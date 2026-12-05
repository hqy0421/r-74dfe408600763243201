"""Exercise the real mobile viewport, working draft, and downloaded print artifact."""

import argparse
from pathlib import Path
from tempfile import TemporaryDirectory
from xml.etree import ElementTree

from playwright.sync_api import expect, sync_playwright


def smoke(url, executable):
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=executable)
        page = browser.new_page(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(url)
        expect(page.locator("#check-summary")).to_have_text("通过")
        assert page.evaluate("document.documentElement.scrollWidth === 390 && innerWidth === 390 && visualViewport.width === 390")

        page.locator("#objects").select_option("lake-label")
        form = page.locator("#object-form")
        form.locator('[name="x"]').fill("38")
        form.locator('[name="y"]').fill("65")
        form.get_by_role("button", name="应用图元修改").click()
        expect(page.get_by_role("button", name="下载凸印 SVG")).to_be_disabled()
        page.get_by_role("button", name="上升通路与蓄水标记净距", exact=False).click()
        expect(page.locator("#objects")).to_have_value("vapour")
        page.get_by_role("button", name="撤销", exact=True).click()
        expect(page.locator("#check-summary")).to_have_text("通过")

        page.locator("#objects").select_option("lake-label")
        form.get_by_role("button", name="第 6 点").tap()
        expect(form.get_by_role("button", name="第 6 点")).to_have_attribute("aria-pressed", "true")
        page.reload()
        page.locator("#objects").select_option("lake-label")
        expect(form.get_by_role("button", name="第 6 点")).to_have_attribute("aria-pressed", "true")

        with TemporaryDirectory() as temporary:
            with page.expect_download() as receipt:
                page.get_by_role("button", name="下载凸印 SVG").click()
            output = Path(temporary) / "print.svg"
            receipt.value.save_as(output)
            svg = ElementTree.parse(output).getroot()
            assert svg.attrib["width"] == "148mm" and svg.attrib["height"] == "180mm"
            dots = svg.findall(".//{http://www.w3.org/2000/svg}circle")
            assert any(dot.get("cx") == "27.5" and dot.get("cy") == "130" for dot in dots)
            assert all("data-object" not in node.attrib for node in svg.iter())

        page.evaluate("""() => {
          window.print = () => {
            window.printed = document.querySelector('#print-sheet svg').outerHTML;
          };
        }""")
        page.get_by_role("button", name="打印实际尺寸").click()
        assert page.evaluate("window.printed.includes('viewBox=\"0 0 148 180\"')")
        assert not errors, errors
        browser.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default="http://127.0.0.1:4173")
    parser.add_argument("--chromium", help="Path to an already installed Chromium")
    args = parser.parse_args()
    smoke(args.url, args.chromium)
    print("Mobile edit, preflight, reload, SVG download, and print document checked.")
