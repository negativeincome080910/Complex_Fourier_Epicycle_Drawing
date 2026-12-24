---
title: Fourier Epicycles
sdk: static
app_file: index.html
---

# Fourier Epicycles

Watch rotating vectors trace an image one contour at a time. Choose a built-in example or upload a PNG, JPEG or WebP. Images stay in your browser.

## Run locally

For the website, run `python -m http.server 8000 --bind 127.0.0.1` from the project root and open [localhost](http://127.0.0.1:8000/). The browser loads Pyodide, NumPy and OpenCV from jsDelivr.

For the desktop program, install the dependencies with `python -m pip install -r requirements.txt`. Run `python main.py` for the built-in star or `python main.py path/to/image.png` for an image.

## Mathematical derivation
