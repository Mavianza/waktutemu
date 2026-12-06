"""Tes alur browser dengan HTML yang dibuka langsung tanpa jaringan."""
import json
import os
from pathlib import Path
import unittest

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
HTML = Path(os.environ.get("WAKTUTEMU_HTML", ROOT / "WaktuTemu.html")).resolve()
SHOTS = os.environ.get("WAKTUTEMU_SCREENSHOTS")


class BrowserFlow(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        playwright = sync_playwright().start()
        cls.addClassCleanup(playwright.stop)
        cls.browser = playwright.chromium.launch(
            executable_path=os.environ.get("WAKTUTEMU_CHROMIUM") or None, args=["--no-sandbox"]
        )
        cls.addClassCleanup(cls.browser.close)

    def setUp(self):
        context = self.browser.new_context(offline=True, accept_downloads=True, viewport={"width": 1366, "height": 768})
        self.addCleanup(context.close)
        self.page = context.new_page()
        self.errors = []
        self.remote = []
        self.page.on("pageerror", lambda error: self.errors.append(str(error)))
        self.page.on("request", lambda req: self.remote.append(req.url) if req.url.startswith(("http:", "https:")) else None)
        self.page.goto(HTML.as_uri())

    def tearDown(self):
        self.assertEqual(self.errors, [])
        self.assertEqual(self.remote, [])

    def button(self, text):
        return self.page.get_by_role("button", name=text, exact=True)

    def shot(self, filename):
        if SHOTS:
            self.page.screenshot(path=Path(SHOTS) / filename, quality=65, full_page=True)

    def get_download(self, button):
        with self.page.expect_download() as item:
            button.click()
        return item.value.suggested_filename, item.value.path().read_bytes()

    def test_demo_order_and_export_exact_time(self):
        p = self.page
        expect(p.locator("#empty-title")).to_have_text("Belum ada peserta")
        self.shot("awal.jpg")
        self.button("Muat contoh fiktif").focus()
        p.keyboard.press("Enter")
        first = p.locator(".slot").first
        expect(first).to_contain_text("10:00–10:30")
        expect(first).to_contain_text("3/3 tersedia")
        self.shot("hasil.jpg")
        name, data = self.get_download(first.get_by_role("button", name="Unduh .ics"))
        self.assertEqual(name, "waktutemu.ics")
        self.assertIn(b"DTSTART:20261208T020000Z\r\nDTEND:20261208T023000Z", data)
        p.locator("#filter").select_option("2026-12-09")
        expect(p.locator(".slot").first).to_contain_text("16:30–17:00")
        expect(p.locator(".slot").first).to_contain_text("Opsional bentrok: Sari")
        p.reload()
        expect(p.locator(".slot").first).to_contain_text("10:00–10:30")

    def test_conflict_and_invalid_import_do_not_offer_wrong_calendar(self):
        p = self.page
        self.button("Muat contoh fiktif").click()
        before = self.get_download(self.button("Simpan JSON"))[1]
        invalid = json.loads(before)
        invalid["members"][0]["windows"][0]["to"] = 0
        p.locator("#file").set_input_files({"name": "gagal.json", "mimeType": "application/json", "buffer": json.dumps(invalid).encode()})
        expect(p.locator("#notice")).to_contain_text("Cadangan ditolak")
        self.assertEqual(self.get_download(self.button("Simpan JSON"))[1], before)
        p.locator("#duration").select_option("105")
        expect(p.locator(".slot").first.get_by_role("button", name="Unduh .ics")).to_be_disabled()
        self.button("Terapkan rencana").click()
        expect(p.locator("#empty-title")).to_have_text("Belum ada waktu yang cocok")
        p.locator("#near").check()
        expect(p.locator(".slot").first).to_contain_text("Wajib bentrok")
        expect(p.get_by_role("button", name="Unduh .ics")).to_have_count(0)
        self.shot("bentrok.jpg")
        p.once("dialog", lambda dialog: dialog.accept())
        p.locator("#file").set_input_files({"name": "cadangan.json", "mimeType": "application/json", "buffer": before})
        expect(p.locator("#notice")).to_contain_text("Cadangan dipulihkan")
        expect(p.locator(".slot").first).to_contain_text("10:00–10:30")
        self.assertEqual(self.get_download(self.button("Simpan JSON"))[1], before)

    def test_add_multiple_ranges_validation_and_mobile(self):
        p = self.page
        p.set_viewport_size({"width": 390, "height": 844})
        self.button("Tambah").click()
        self.button("Simpan peserta").click()
        expect(p.locator("#form-error")).to_contain_text("Nama peserta")
        p.locator("#person-name").fill("Alya")
        p.locator("#windows .range").first.locator("input").nth(1).fill("09:15")
        self.button("Tambah rentang").click()
        current = p.locator("#windows .range").last.locator("input")
        current.nth(0).fill("09:15")
        current.nth(1).fill("09:30")
        self.button("Simpan peserta").click()
        expect(p.locator(".slot").first).to_contain_text("09:00–09:30")
        for width in (390, 320):
            p.set_viewport_size({"width": width, "height": 844})
            self.assertLessEqual(p.evaluate("document.documentElement.scrollWidth"), width)
        p.set_viewport_size({"width": 390, "height": 844})
        self.shot("ponsel.jpg")


if __name__ == "__main__":
    unittest.main(verbosity=2)
