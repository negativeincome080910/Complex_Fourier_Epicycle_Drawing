from pathlib import Path

import cv2
import numpy as np


def extract_contours(image_path, visualize=False):
    image = cv2.imread(str(image_path), cv2.IMREAD_UNCHANGED)

    if image is None:
        raise FileNotFoundError(f"Could not load image: {image_path}")

    if image.dtype == np.uint16:
        image = (image >> 8).astype(np.uint8)
    return contours_from_pixels(image, visualize)


def largest_contour(contours):
    contour = max(contours, key=cv2.contourArea, default=None)
    if contour is None or cv2.contourArea(contour) <= 0:
        raise ValueError("No closed outline found. Try a higher-contrast image.")
    return contour


def contours_from_pixels(image, visualize=False, *, detailed=False, adaptive=False):
    """Accept grayscale, BGR or BGRA pixels. Use alpha for clear backgrounds."""
    if image.ndim == 2:
        gray = image
    elif image.shape[2] == 4 and np.median(border(image[:, :, 3])) < 128:
        alpha = image[:, :, 3]
        gray = alpha
        if detailed and np.any(alpha > 127):
            # Preserve contrasting ink inside opaque artwork on a clear canvas.
            ink = cv2.cvtColor(image, cv2.COLOR_BGRA2GRAY)
            if np.median(ink[alpha > 127]) < 128:
                ink = cv2.bitwise_not(ink)
            gray = cv2.multiply(ink, alpha, scale=1 / 255)
    else:
        gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    kernel = 3 if detailed else 7
    blurred = cv2.GaussianBlur(gray, (kernel, kernel), 0)
    _, edges = cv2.threshold(blurred, 0, 255, cv2.THRESH_BINARY | cv2.THRESH_OTSU)
    if np.median(border(edges)) > 127:
        edges = cv2.bitwise_not(edges)
        blurred = cv2.bitwise_not(blurred)
    if detailed and adaptive:
        block = max(15, min(gray.shape) // 8 | 1)
        edges = cv2.adaptiveThreshold(blurred, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C,
                                      cv2.THRESH_BINARY, block, -5)

    contours, _ = cv2.findContours(
        edges,
        cv2.RETR_TREE if detailed else cv2.RETR_EXTERNAL,
        cv2.CHAIN_APPROX_NONE
    )

    if visualize:
        print("Number of contours:", len(contours))
        visualize_processing(image, blurred, edges)

    return contours


def border(channel):
    return np.concatenate((channel[0], channel[-1], channel[:, 0], channel[:, -1]))


def visualize_processing(image, blurred, edges):
    import matplotlib.pyplot as plt

    fig, axes = plt.subplots(1, 3, figsize=(15, 5))

    axes[0].imshow(cv2.cvtColor(image, cv2.COLOR_BGR2RGB))
    axes[0].set_title("Original")

    axes[1].imshow(blurred, cmap="gray")
    axes[1].set_title("Grayscale and blurred")

    axes[2].imshow(edges, cmap="gray")
    axes[2].set_title("Foreground")

    for ax in axes:
        ax.axis("off")

    fig.tight_layout()
    plt.show()


if __name__ == "__main__":
    extract_contours(
        Path(__file__).with_name("uiuc.png"),
        visualize=True
    )