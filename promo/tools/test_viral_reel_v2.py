"""Run with python promo/tools/test_viral_reel_v2.py."""
import importlib.util
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import numpy as np

spec = importlib.util.spec_from_file_location(
    "reel", Path(__file__).with_name("build-viral-reel-v2.py"))
reel = importlib.util.module_from_spec(spec)
spec.loader.exec_module(reel)


class ReelTest(unittest.TestCase):
    def test_loop_and_framing(self):
        first, _, ken, last = reel.SHOTS
        self.assertEqual(last[1] + last[2], first[1])
        self.assertEqual(first[3:], last[3:])
        # Keep the milk label and Ken's eyes clear in these recordings.
        self.assertGreaterEqual(first[4], 188)
        self.assertGreaterEqual(ken[4], 220)
        self.assertEqual(reel.FRAMES, 657)

    def test_invalid_crop_or_short_recording(self):
        video = dict(width=1080, height=1920, r_frame_rate="30/1", nb_frames=300)
        reel.filters([video] * 3)
        for change in (dict(width=909), dict(height=1861), dict(nb_frames=215)):
            with self.assertRaises(ValueError):
                reel.filters([video | change] * 3)

    def test_actual_subtitle_raster_and_timing(self):
        with tempfile.TemporaryDirectory() as folder:
            tmp = Path(folder)
            reel.check_type(tmp)
            result = (tmp / "lines.ass").read_text(encoding="utf-8")
            self.assertEqual(result.count(r"\pos(540,410)"), len(reel.LINES))
            self.assertIn("0:00:17.85", result)
            with patch.object(reel, "LINES", [(0, 2, "a"), (1, 3, "b")]):
                with self.assertRaises(ValueError):
                    reel.check_type(tmp)

    def test_no_effect_crosses_loop(self):
        with self.assertRaises(ValueError):
            reel.effect(np.zeros(reel.SR), .9, {"t": 0, "d": .1})

    def test_stream_order(self):
        data = b'{"streams":[{"codec_type":"audio"},{"codec_type":"data"},{"codec_type":"video"}]}'
        with patch.object(reel.subprocess, "check_output", return_value=data):
            self.assertIn("video", reel.probe("demo.mp4"))


if __name__ == "__main__":
    unittest.main()
