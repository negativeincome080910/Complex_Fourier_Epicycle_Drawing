"""Draw a fixed chain or animate one closed lap with the same drawing code."""
import numpy as np
import matplotlib.pyplot as plt
from matplotlib.animation import FuncAnimation
from matplotlib.patches import Circle

from fourier import positions, reconstruct


def draw(coefficients, frequencies, *, time=None, frames=240, fps=30):
    """Return (figure, animation). Supplying time in [0, 1] draws a still."""
    if frames < 2 or fps <= 0 or (time is not None and not 0 <= time <= 1):
        raise ValueError("Use at least two frames, positive fps, and time in [0, 1].")

    radii = np.abs(coefficients)
    # The sum of the radii bounds the entire moving chain at every instant.
    limit = max(1e-9, 1.06 * radii.sum())
    fig, ax = plt.subplots(figsize=(6, 6), facecolor="#13294B")
    fig.subplots_adjust(0, 0, 1, 1)
    ax.set(xlim=(-limit, limit), ylim=(-limit, limit), aspect="equal")
    ax.set_axis_off()

    circles = []
    for radius in radii:
        circle = Circle((0, 0), radius, fill=False, color="#707372", lw=0.85, alpha=0.62)
        ax.add_patch(circle)
        circles.append(circle)
    chain, = ax.plot([], [], color="#FF5F05", lw=1.3)
    trace, = ax.plot([], [], color="#FF5F05", lw=2.1)
    pen, = ax.plot([], [], "o", color="#FFF", markersize=4)

    # Sample the trace more densely than the animation so corners stay smooth.
    steps = max(1, int(np.ceil(12 * np.max(np.abs(frequencies)) / frames)))
    end_time = 1.0 if time is None else time
    times = np.linspace(0, end_time, frames * steps + 1)
    path = reconstruct(times, coefficients, frequencies)

    def update(frame):
        index = frame * steps
        points = positions(times[index], coefficients, frequencies)
        for circle, center in zip(circles, points[:-1]):
            circle.center = (center.real, center.imag)
        chain.set_data(points.real, points.imag)
        trail = path[:index + 1]
        trace.set_data(trail.real, trail.imag)
        pen.set_data([points[-1].real], [points[-1].imag])
        return (*circles, chain, trace, pen)

    if time is not None:
        update(frames)
        return fig, None

    animation = FuncAnimation(fig, update, frames=frames + 1,
                              interval=1000 / fps, repeat=True, repeat_delay=750)
    return fig, animation
