from pathlib import Path

import cv2
import matplotlib.pyplot as plt


def extract_contours(image_path, visualize=False):
    image = cv2.imread(str(image_path))

    if image is None:
        raise FileNotFoundError(f"Could not load image: {image_path}")

    gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    blurred = cv2.GaussianBlur(gray, (7, 7), 0)
    _, edges = cv2.threshold(
        blurred,
        0,
        255,
        cv2.THRESH_BINARY_INV | cv2.THRESH_OTSU
    )

    contours, _ = cv2.findContours(
        edges,
        cv2.RETR_EXTERNAL,
        cv2.CHAIN_APPROX_NONE
    )

    if visualize:
        print("Number of contours:", len(contours))
        visualize_processing(image, blurred, edges)

    return contours


def visualize_processing(image, blurred, edges):
    fig, axes = plt.subplots(1, 3, figsize=(15, 5))

    axes[0].imshow(cv2.cvtColor(image, cv2.COLOR_BGR2RGB))
    axes[0].set_title("Original")

    axes[1].imshow(blurred, cmap="gray")
    axes[1].set_title("Grayscale and blurred")

    axes[2].imshow(edges, cmap="gray")
    axes[2].set_title("Canny edges")

    for ax in axes:
        ax.axis("off")

    fig.tight_layout()
    plt.show()


if __name__ == "__main__":
    extract_contours(
        Path(__file__).with_name("uiuc.png"),
        visualize=True
    )