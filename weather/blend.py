"""The score, and the two small fits behind it.

Weights say how much to believe each model; the calibration curve turns the
weighted cloud figure into the cloud that was actually seen at such times.
"""
import numpy as np


def project_simplex(v):
    """The nearest weights to v that are all at least 0 and add up to 1."""
    u = np.sort(v)[::-1]
    excess = np.cumsum(u) - 1
    keep = np.nonzero(u - excess / np.arange(1, len(v) + 1) > 0)[0][-1]
    return np.maximum(v - excess[keep] / (keep + 1), 0)


def fit_weights(forecasts, truth, steps=4000):
    """Least-squares weights for forecasts (hours x models), none negative, summing to 1."""
    x, y = np.asarray(forecasts, float), np.asarray(truth, float)
    gram, target = x.T @ x / len(y), x.T @ y / len(y)
    step = 1 / np.linalg.eigvalsh(gram)[-1]
    w = np.full(x.shape[1], 1 / x.shape[1])
    for _ in range(steps):
        w = project_simplex(w - step * (gram @ w - target))
    return w


def isotonic(x, y, bins=101):
    """A rising curve through (x, y): knots (xs, ys) for np.interp.

    x is grouped into equal steps of 0-1 first, then neighbouring groups that
    would make the curve fall are pooled.
    """
    x, y = np.asarray(x, float), np.asarray(y, float)
    group = np.clip(np.rint(x * (bins - 1)).astype(int), 0, bins - 1)
    blocks = []  # [sum x, sum y, count]
    for g in np.unique(group):
        here = group == g
        blocks.append([x[here].sum(), y[here].sum(), here.sum()])
        while len(blocks) > 1 and blocks[-2][1] / blocks[-2][2] >= blocks[-1][1] / blocks[-1][2]:
            last = blocks.pop()
            blocks[-1] = [a + b for a, b in zip(blocks[-1], last)]
    return [b[0] / b[2] for b in blocks], [b[1] / b[2] for b in blocks]


def combine(values, weights):
    """Weighted mean of the models that have a value; None if none do."""
    have = [(values[m], w) for m, w in weights.items() if values.get(m) is not None and w > 0]
    total = sum(w for _, w in have)
    return sum(v * w for v, w in have) / total if total else None


def expected_cloud(values, recipe):
    """Cloud share 0-1 expected for one hour. values is {model: cloud share}."""
    mixed = combine(values, recipe["weights"])
    if mixed is None:
        return None
    if "curve" in recipe:
        mixed = float(np.interp(mixed, *recipe["curve"]))
    return mixed


def score(hours, recipe):
    """0-100: the share of these dark hours expected to be clear; None if not forecast."""
    cloud = [expected_cloud(values, recipe) for values in hours]
    if not cloud or any(c is None for c in cloud):
        return None
    return round(100 * (1 - sum(cloud) / len(cloud)))
