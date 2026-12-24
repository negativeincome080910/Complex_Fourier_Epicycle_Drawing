import numpy as np
def resample_contour(contour, N: int, *, centered=True):
    points = np.asarray(contour, dtype=float).reshape(-1, 2)
    w = points[:, 0]-1j*points[:, 1]
    mask = np.concatenate(([True], np.diff(w)!=0))
    w = w[mask]
    if w[-1] != w[0]:
        w = np.append(w, w[0])

    d = np.abs(np.diff(w))
    s = np.concatenate(([0], np.cumsum(d)))
    L = s[-1] # max distance

    targets = np.linspace(0, L, N, endpoint=False)
    z = np.interp(targets, s, w)
    return z - np.mean(z) if centered else z
