import unittest
from unittest.mock import patch

import cv2
import numpy as np

from browser_pipeline import Pipeline
from fourier import analyze, reconstruct, strongest
from sampling_contour import resample_contour


class PipelineTests(unittest.TestCase):
    def setUp(self):
        self.mask = np.zeros((160, 200), np.uint8)
        cv2.fillPoly(self.mask, [np.array([[15, 17], [125, 33], [100, 141]])], 255)
        cv2.circle(self.mask, (175, 80), 10, 255, -1)
        # Reference the original dark-on-light segmentation.
        blurred = cv2.GaussianBlur(255 - self.mask, (7, 7), 0)
        _, binary = cv2.threshold(blurred, 0, 255, cv2.THRESH_BINARY_INV | cv2.THRESH_OTSU)
        contours, _ = cv2.findContours(binary, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
        self.reference = max(contours, key=cv2.contourArea)
        self.pipeline = Pipeline()

    def test_polarity_and_transparency(self):
        transparent = np.zeros((*self.mask.shape, 4), np.uint8)
        transparent[:, :, 3] = self.mask
        for rgba in (cv2.cvtColor(self.mask, cv2.COLOR_GRAY2RGBA),
                     cv2.cvtColor(255 - self.mask, cv2.COLOR_GRAY2RGBA), transparent):
            self.pipeline.load(rgba)
            np.testing.assert_array_equal(self.pipeline.contour, self.reference)

    def test_blank(self):
        for value in (0, 255):
            with self.assertRaises(ValueError):
                self.pipeline.load(np.full((80, 80, 4), value, np.uint8))

    def test_trace_and_cache(self):
        self.pipeline.load(cv2.cvtColor(self.mask, cv2.COLOR_GRAY2RGBA))
        with patch('browser_pipeline.analyze', wraps=analyze) as fft:
            for n in (128, 513, 1024, 4096):
                samples = resample_contour(self.reference, n)
                for k in (1, 40, n):
                    with self.subTest(n=n, k=k):
                        result = self.pipeline.compute(n, k)
                        c, f = strongest(*analyze(samples), k)
                        terms = result[:3*k].reshape(-1, 3)
                        np.testing.assert_allclose(terms, np.column_stack((c.real, c.imag, f)))
                        trace = result[3*k+2*n:].view(complex)
                        indices = np.linspace(0, len(trace)-1, 41, dtype=int)
                        expected = reconstruct(indices / len(trace), c, f)
                        np.testing.assert_allclose(trace[indices], expected, atol=1e-9)
                        if k == n:
                            np.testing.assert_allclose(trace[::len(trace)//n], samples, atol=1e-9)
            self.assertEqual(fft.call_count, 4)


class DrawingTests(unittest.TestCase):
    def setUp(self):
        from browser_pipeline import Drawing
        self.drawing = Drawing()
        mask = np.zeros((240, 240), np.uint8)
        cv2.circle(mask, (120, 120), 100, 255, -1)
        for x in (80, 160):
            cv2.circle(mask, (x, 92), 11, 0, -1)
        cv2.ellipse(mask, (120, 155), (32, 7), 0, 0, 360, 0, -1)
        cv2.circle(mask, (8, 8), 2, 255, -1)
        self.mask = mask
        self.drawing.load(cv2.cvtColor(mask, cv2.COLOR_GRAY2RGBA))

    def test_offsets_and_selection(self):
        outlines = self.drawing.detect("detailed", 500, 16)
        self.assertEqual(len(outlines), 4)
        with patch('browser_pipeline.analyze', wraps=analyze) as fft:
            rows = self.drawing.compute(512, 512, [True]*4)
            self.assertEqual(len(rows), 4)
            for points, (x, y, length, values) in zip(outlines, rows):
                expected = resample_contour(points, 512, centered=False)
                recovered = values[5*512:].view(complex)[::4] + complex(x, y)
                np.testing.assert_allclose(recovered, expected, atol=1e-9)
            eyes = self.drawing.compute(512, 40, [False, False, True, True])
            np.testing.assert_allclose(sorted(x for x, *_ in eyes), [80, 160], atol=.1)
            self.assertEqual(fft.call_count, 4)

    def test_polarity_transparency_limits_and_single(self):
        transparent = cv2.cvtColor(self.mask, cv2.COLOR_GRAY2RGBA)
        transparent[:, :, 3] = self.mask
        transparent[:, :, :3] = 0
        for image in [transparent, cv2.cvtColor(255-self.mask, cv2.COLOR_GRAY2RGBA)]:
            self.drawing.load(image)
            self.assertEqual(len(self.drawing.detect("detailed", 500, 16)), 4)
            self.assertEqual(len(self.drawing.detect("detailed", 500, 2)), 2)
            self.assertEqual(len(self.drawing.detect("single", 500, 16)), 1)
