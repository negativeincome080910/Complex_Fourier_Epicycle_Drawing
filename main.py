"""Run with python main.py uiuc.png or python main.py --demo."""
import argparse
from pathlib import Path

import matplotlib.pyplot as plt
from matplotlib.animation import PillowWriter
import numpy as np

from fourier import analyze, strongest
from visualization import draw


def sample_image(image_path, sample_count):
    """Use the project's existing OpenCV and resampling modules."""
    import cv2
    from image_processing import extract_contours
    from sampling_contour import resample_contour

    contours = extract_contours(str(image_path))
    contour = max(contours, key=cv2.contourArea, default=None)
    if contour is None or cv2.contourArea(contour) <= 0:
        raise ValueError("No closed outline found. Try a higher-contrast image.")
    return resample_contour(contour, sample_count)


def demo_contour(sample_count):
    """A five-pointed star with equal-length edges, sampled around its perimeter."""
    angles = np.pi / 2 + np.arange(10) * np.pi / 5
    corners = np.tile([1.0, 0.45], 5) * np.exp(1j * angles)
    return np.interp(np.arange(sample_count) * 10 / sample_count,
                     np.arange(11), np.append(corners, corners[0]))


def main():
    parser = argparse.ArgumentParser(description="Draw an outline using Fourier epicycles.")
    source = parser.add_mutually_exclusive_group()
    source.add_argument("image", nargs="?", type=Path, help="Input image (default: uiuc.png)")
    source.add_argument("--demo", action="store_true", help="Use a built-in star")
    parser.add_argument("-N", "--samples", type=int, default=2048)
    parser.add_argument("-K", "--terms", type=int, default=40)
    parser.add_argument("--time", type=float, help="Show a still at a fraction of a lap (0 to 1)")
    parser.add_argument("--output", type=Path, help="Save a .gif animation or a .png still")
    args = parser.parse_args()
    if not 3 <= args.samples or not 1 <= args.terms <= args.samples:
        parser.error("Choose N >= 3 and 1 <= K <= N.")
    if args.time is not None and not 0 <= args.time <= 1:
        parser.error("--time must be between 0 and 1.")
    if args.output:
        extension = args.output.suffix.lower()
        if extension == ".png" and args.time is None:
            args.time = 1.0
        if extension not in (".png", ".gif") or (extension == ".gif" and args.time is not None):
            parser.error("Use .png for a still or .gif for animation without --time.")

    if args.demo:
        z = demo_contour(args.samples)
    else:
        image = args.image or Path(__file__).with_name("gt.png")
        if not image.is_file():
            parser.error(f"Image not found: {image}. Supply a path or try --demo.")
        try:
            z = sample_image(image, args.samples)
        except (ImportError, ValueError, FileNotFoundError) as error:
            parser.error(str(error))

    coefficients, frequencies = analyze(z)
    c, n = strongest(coefficients, frequencies, args.terms)
    # Keep the animation alive until the plot window closes.
    fig, animation = draw(c, n, time=args.time)
    if args.output is None:
        plt.show()
    elif animation is None:
        fig.savefig(args.output, dpi=180)
    else:
        animation.save(str(args.output), writer=PillowWriter(fps=60), dpi=80)
    plt.close(fig)


if __name__ == "__main__":
    main()
