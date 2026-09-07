"""
Synthetic (in-memory) produce image generators used by the AI grading
verification script. Each generator returns (jpg_bytes, ) so callers can
base64-encode and send them to /api/ai/grade-quality as a crop photo.

These are OpenCV/NumPy drawings (no ML, no disk), designed to produce images
that the real vision inspector reliably classifies:
  - clean colorful produce  -> Grade A / Grade B
  - visibly damaged produce -> Rejected
  - heavy blur/smear         -> Unable to assess reliably
"""
import cv2
import numpy as np


def make_test_tomato():
    img = np.zeros((300, 300, 3), dtype=np.uint8) + 240
    cv2.circle(img, (150, 150), 90, (225, 35, 25), -1)
    cv2.circle(img, (150, 65), 18, (35, 160, 45), -1)
    _, b = cv2.imencode(".jpg", cv2.cvtColor(img, cv2.COLOR_RGB2BGR))
    return b


def make_test_potato():
    img = np.zeros((300, 300, 3), dtype=np.uint8) + 240
    cv2.ellipse(img, (150, 150), (95, 75), 15, 0, 360, (175, 135, 85), -1)
    _, b = cv2.imencode(".jpg", cv2.cvtColor(img, cv2.COLOR_RGB2BGR))
    return b


def make_test_onion():
    img = np.zeros((300, 300, 3), dtype=np.uint8) + 240
    cv2.circle(img, (150, 150), 85, (165, 45, 95), -1)
    cv2.circle(img, (150, 68), 12, (180, 140, 70), -1)
    _, b = cv2.imencode(".jpg", cv2.cvtColor(img, cv2.COLOR_RGB2BGR))
    return b


def make_test_mango():
    img = np.zeros((300, 300, 3), dtype=np.uint8) + 240
    cv2.ellipse(img, (150, 150), (65, 95), 25, 0, 360, (240, 170, 30), -1)
    _, b = cv2.imencode(".jpg", cv2.cvtColor(img, cv2.COLOR_RGB2BGR))
    return b


def make_test_damaged():
    img = np.zeros((300, 300, 3), dtype=np.uint8) + 240
    cv2.circle(img, (150, 150), 90, (220, 30, 25), -1)
    cv2.circle(img, (150, 150), 55, (25, 20, 15), -1)
    cv2.circle(img, (130, 160), 30, (150, 150, 150), -1)
    _, b = cv2.imencode(".jpg", cv2.cvtColor(img, cv2.COLOR_RGB2BGR))
    return b


def make_test_blurry():
    img = np.random.randint(230, 250, (300, 300, 3), dtype=np.uint8)
    img = cv2.GaussianBlur(img, (31, 31), 0)
    _, b = cv2.imencode(".jpg", img)
    return b