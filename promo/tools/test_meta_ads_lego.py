"""python -m unittest promo/tools/test_meta_ads_lego.py -v"""
import importlib.util
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("lego", Path(__file__).with_name("build-meta-ads-lego.py"))
lego = importlib.util.module_from_spec(spec)
spec.loader.exec_module(lego)


class MetaAdsTest(unittest.TestCase):
    @unittest.skipUnless(os.getenv("META_BROWSER"), "Opcional con Playwright y META_BROWSER=msedge")
    def test_preview(self):
        from playwright.sync_api import sync_playwright

        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel=os.environ["META_BROWSER"])
            page = browser.new_page()
            page.goto((lego.PROMO / "meta-ads-preview.html").as_uri())
            page.check("#guide")
            for width in (360, 851, 1280):
                page.set_viewport_size({"width": width, "height": 900})
                for placement in ("reels", "stories", "feed"):
                    page.select_option("#placement", placement)
                    self.assertLessEqual(page.evaluate("document.documentElement.scrollWidth"), width)
                    guide = page.locator("#safe").bounding_box()
                    panel = ".feedOnly:has(.headline)" if placement == "feed" else ".bottom"
                    self.assertGreaterEqual(page.locator(panel).bounding_box()["y"],
                                            guide["y"] + guide["height"])
            page.click("#loop")
            page.wait_for_function("Array.from(document.querySelectorAll('.hooks video')).every(v => v.currentTime > 2)")
            page.wait_for_function("Array.from(document.querySelectorAll('.hooks video')).every(v => v.currentTime < 1)")
            page.click("#loop")
            for i, key in enumerate(lego.HOOKS):
                page.locator("nav button").nth(i).click()
                self.assertTrue(page.locator("#player").get_attribute("src").endswith(key + ".mp4"))
                page.click("#play")
                page.wait_for_function("document.querySelector('#player').currentTime > .1")
                page.click("#play")
            browser.close()

    def test_edit(self):
        self.assertEqual(lego.FRAMES, 840)
        self.assertEqual(len(lego.HOOKS), 3)
        for shots, _ in lego.HOOKS.values():
            edit = shots + lego.BODY
            self.assertEqual(sum(s[2] for s in shots), 90)
            self.assertEqual(sum(s[2] for s in edit), 840)
            self.assertEqual(edit[-1][2], 120)
        self.assertEqual([s[0] for s in lego.BODY], [0, 0, 1, 3, 3, 2, 2, 2])
        cursor = 0
        for start, end, _ in lego.LINES:
            self.assertEqual(start, cursor)
            self.assertGreaterEqual(end-start, 1)
            cursor = end
        self.assertEqual(cursor, 25)

    def test_raster(self):
        with tempfile.TemporaryDirectory() as folder:
            bounds = lego.check_type(Path(folder))
        self.assertEqual(len(bounds), len(lego.LINES)+3)
        for left, top, right, bottom in bounds:
            self.assertTrue(80 <= left < right < 900)
            self.assertTrue(260 <= top < bottom <= 1480)

    def test_reject_invalid_captions(self):
        with tempfile.TemporaryDirectory() as folder:
            for lines in ([(0, 2, "a"), (1, 25, "b")], [(0, 24, "a")],
                          [(0, 25, r"a\Nb\Nc")], [(0, 25, "W"*40)]):
                with self.subTest(lines=lines), patch.object(lego, "LINES", lines):
                    with self.assertRaises(ValueError):
                        lego.check_type(Path(folder))

    def test_anki_silence(self):
        with tempfile.TemporaryDirectory() as folder:
            raw = lego.ff(folder, "-f", "lavfi", "-i", lego.audio_source(3, {}, 3),
                          "-f", "s16le", "-")
        self.assertEqual(raw, bytes(48000*3*2))
        for src in range(3):
            with self.assertRaises(ValueError):
                lego.audio_source(src, {}, 3)
        self.assertIn("[3:a:0]", lego.audio_source(3, {"audio": {}}, 3))

    def test_rendered_body(self):
        paths = [lego.PROMO / f"meta-ad-{key}.mp4" for key in lego.HOOKS]
        if not any(p.exists() for p in paths):
            self.skipTest("Generá los MP4 para comparar las pistas finales")
        for path in paths:
            lego.verify(path)
        for track in ("v", "a"):
            hashes = [lego.body_hash(p, track) for p in paths]
            self.assertEqual(len(set(hashes)), 1)


if __name__ == "__main__":
    unittest.main()

