---
title: Fourier Epicycles
sdk: static
app_file: index.html
---

# Fourier Epicycles

Watch rotating vectors trace the Illinois logo one contour at a time, or upload a PNG, JPEG or WebP. Images stay in your browser.

## Run locally

For the website, run `python -m http.server 8000 --bind 127.0.0.1` from the project root and open [localhost](http://127.0.0.1:8000/). The browser loads Pyodide, NumPy and OpenCV from jsDelivr.

For the desktop program, install the dependencies with `python -m pip install -r requirements.txt`. Run `python main.py` for the built-in star or `python main.py path/to/image.png` for an image.

## Regenerate the starting animation

After changing `illinois.png` or the Python pipeline, run `python scripts/generate_examples.py` from the project root. It updates `web/presets/Illinois.bin` and the cache version in `index.html`. Use `python scripts/generate_examples.py --check` to verify the generated files with the same local dependencies.

## My Motivation
I was immediately captivated by the idea of approximating a function using Fourier Series in UIUC MATH 285 coursework. In fact, the fact that I can break down virtually any periodic function as a linear combination of Fourier trigonometric basis fascinated me. 

I will use the full Fourier Series from the textbook's Theorem 13.2: For a real, piecewise $C^2$ function with period $2L$ and only jump discontinuities, the full Fourier series is

$$
A_0 + \sum_{n=1}^{\infty}
\left[
A_n\cos\left(\frac{n\pi x}{L}\right)
+B_n\sin\left(\frac{n\pi x}{L}\right)
\right]
$$

with

$$
A_0=\frac{1}{2L}\int_{0}^{2L} f(x) dx
$$

$$
A_n=\frac{1}{L}\int_{0}^{2L} f(x)cos(\frac{n\pi x}{L}) dx
$$

$$
B_n=\frac{1}{L}\int_{0}^{2L} f(x)sin(\frac{n\pi x}{L}) dx
$$

Example 13.4 illustrates a classic application of Fourier series. Consider the following square wave, extended periodically with period $2L=1$.

```math
f(x)=\begin{cases}
1, & 0 \lt x \lt \frac{1}{2} \\
0, & \frac{1}{2} \lt x \lt 1
\end{cases}
```
This gives me the Fourier Approximation:

$$
S(x)=\frac{1}{2}+\sum_{n=1}^{N} \frac{1-cos(\pi n)}{\pi n} sin(2\pi nx)
$$

with $N=26$.
As shown:
![Fourier approximation of a square wave](assets/square-wave.png)

After watching [3Blue1Brown](https://www.3blue1brown.com/lessons/fourier-series/)'s Fourier Epicycles Drawing, I really wanted to understand how that tool can empower me to draw the outline of any image I can think of.

What I enjoyed the most was its connection to linear algebra - Its way of finding the orthogonal projection of sample points onto an infinite dimensional eigenbasis fascinated me and a lot of the Linear Algebra I learned in high school suddenly clicks.

## Math Derivation

#### 1. Describing rotation with trigonometry
Of course it began with Euler's Formula 

$$
e^{inx}=cos(nx)+isin(nx)
$$

Normalizing the period to $1$ and write $\theta=2\pi nt$ gives

$$
cos(\theta)=\frac{e^{i\theta}+e^{-i\theta}}{2}, \qquad sin(\theta)=\frac{e^{i\theta}-e^{-i\theta}}{2i}
$$

Substituting these into the Full Fourier Series we get:

$$
A_ncos(\theta)+B_nsin(\theta)=\frac{A_n-iB_n}{2}e^{i\theta}+\frac{A_n+iB_n}{2}e^{-i\theta}
$$

Let

$$
c_n=\frac{A_n}{2}-\frac{iB_n}{2}=\frac{A_n-iB_n}{2}, \qquad c_{-n}=\frac{A_n}{2}+\frac{iB_n}{2}=\frac{A_n+iB_n}{2}.
$$

This yields:

$$
\sum_{n=-\infty}^{-1} c_n e^{2\pi int}+c_0+\sum_{1}^{\infty} c_n e^{2\pi int}
$$

This combines into:

$$
\boxed{f(t)=\sum_{n=-\infty}^{\infty} c_n e^{2\pi int}}
$$

To find $c_n$ for a period of 1, substitute the Full Fourier Series' $A_n$, $B_n$ into $c_n$:

$$
c_n=\frac{1}{2} \left[ 2\int_{0}^{1} f(t)cos(2\pi nt)\,dt - 2i\int_{0}^{1} f(t)sin(2\pi nt)\,dt \right]
$$

$$
c_n=\int_{0}^{1} f(t) \left[ cos(2\pi nt)-isin(2\pi nt)\right]\,dt
$$

Remember Euler's Formula:

$$
\boxed{c_n=\int_{0}^{1} f(t)e^{-2 \pi int}\,dt}
$$

