"""Fourier analysis and epicycle geometry for a complex contour."""
import numpy as np


def analyze(z):
    """Return normalized coefficients and signed frequencies in matching order."""
    n = len(z)
    return np.fft.fft(z) / n, np.fft.fftfreq(n, d=1/n)


def strongest(coefficients, frequencies, count):
    """Select paired coefficients and frequencies in decreasing radius order."""
    if not 1 <= count <= len(coefficients):
        raise ValueError("Choose between 1 and N terms.")
    indices = np.argsort(-np.abs(coefficients))[:count]
    return coefficients[indices], frequencies[indices]


def positions(t, coefficients, frequencies):
    """Return the origin and each running endpoint along the last axis."""
    time = np.asarray(t)[..., None]
    vectors = coefficients * np.exp(2j * np.pi * frequencies * time)
    origin = np.zeros_like(vectors[..., :1])
    return np.concatenate((origin, np.cumsum(vectors, axis=-1)), axis=-1)


def reconstruct(t, coefficients, frequencies):
    """The final endpoint is the reconstructed contour position."""
    return positions(t, coefficients, frequencies)[..., -1]


def inverse(coefficients):
    """Recover the samples from ALL normalized coefficients in FFT order."""
    return np.fft.ifft(len(coefficients) * coefficients)
