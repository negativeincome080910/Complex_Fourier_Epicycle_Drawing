"""Cache one sorted spectrum per detected boundary."""
import cv2
import numpy as np

from fourier import analyze, inverse, strongest
from image_processing import contours_from_pixels, largest_contour
from sampling_contour import resample_contour


class Pipeline:
    def __init__(self, contour=None):
        self.contour = contour
        self.n = None

    def load(self, rgba):
        pixels = cv2.cvtColor(rgba, cv2.COLOR_RGBA2BGRA)
        self.contour = largest_contour(contours_from_pixels(pixels))
        self.n = None
        return self.contour.reshape(-1, 2).astype(np.float32).ravel()

    def compute(self, n, k):
        if self.n != n:
            raw = resample_contour(self.contour, n, centered=False)
            self.center = np.mean(raw)
            self.samples = raw - self.center
            self.coefficients, self.frequencies = strongest(*analyze(self.samples), n)
            self.n = n
        c, f = self.coefficients[:k], self.frequencies[:k]
        # Zero padding in signed-frequency order interpolates the closed trace.
        padded = np.zeros(max(2048, 4 * n), dtype=complex)
        padded[np.rint(f).astype(int)] = c
        path = inverse(padded)
        terms = np.column_stack((c.real, c.imag, f))
        return np.concatenate((terms.ravel(), self.samples.view(float), path.view(float)))


class Drawing:
    """Share the source image and retain the location of each centered FFT."""

    def load(self, rgba):
        self.pixels = cv2.cvtColor(rgba, cv2.COLOR_RGBA2BGRA)
        self.method = None

    def detect(self, method, minimum, limit):
        if method != self.method:
            contours = contours_from_pixels(self.pixels, detailed=method != "single",
                                             adaptive=method == "adaptive")
            if method == "single":
                contours = [largest_contour(contours)]
            # Sort by enclosed area so outer boundaries precede nested details.
            ranked = sorted(((cv2.contourArea(c), c) for c in contours),
                            key=lambda pair: -pair[0])
            self.candidates = [(area, Pipeline(c)) for area, c in ranked[:32] if area > 0]
            self.method = method
        # Minimum area in millionths of image area, independent of resolution.
        height, width = self.pixels.shape[:2]
        threshold = (minimum / 1e6) * height * width
        self.parts = [part for area, part in self.candidates[:limit]
                      if method == "single" or area >= threshold]
        if not self.parts:
            raise ValueError("No contours above the minimum area.")
        return [part.contour.astype(np.float32).ravel() for part in self.parts]

    def compute(self, n, k, selected):
        result = []
        for part, enabled in zip(self.parts, selected):
            if not enabled:
                continue
            values = part.compute(n, k)
            result.append([float(part.center.real), float(part.center.imag),
                           cv2.arcLength(part.contour, True), values])
        return result
