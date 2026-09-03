import cv2
import numpy as np
import io
from PIL import Image

def make_test_tomato():
    # 300x300 image, white/neutral background
    img = np.full((300, 300, 3), 240, dtype=np.uint8)
    # Tomato body: vibrant red sphere with 3D gradient
    cv2.circle(img, (150, 150), 90, (20, 20, 210), -1)
    # Natural specular highlight (glossy shine on top-left)
    cv2.circle(img, (120, 120), 20, (80, 80, 245), -1)
    cv2.circle(img, (115, 115), 8, (160, 160, 255), -1)
    # Green calyx / stem on top
    pts = np.array([[150, 60], [140, 75], [160, 75]], np.int32)
    cv2.fillPoly(img, [pts], (30, 140, 30))
    # Smooth blur to simulate real camera
    img = cv2.GaussianBlur(img, (3, 3), 0)
    is_success, buffer = cv2.imencode(".jpg", img)
    return buffer.tobytes()

def make_test_potato():
    # 300x300 image, neutral background
    img = np.full((300, 300, 3), 235, dtype=np.uint8)
    # Potato body: earthy yellowish-tan oval
    cv2.ellipse(img, (150, 150), (100, 70), 15, 0, 360, (110, 160, 195), -1)
    # Natural skin texture and shallow eyes
    cv2.circle(img, (130, 140), 3, (85, 130, 160), -1)
    cv2.circle(img, (170, 160), 4, (85, 130, 160), -1)
    cv2.circle(img, (150, 120), 3, (90, 135, 165), -1)
    img = cv2.GaussianBlur(img, (3, 3), 0)
    is_success, buffer = cv2.imencode(".jpg", img)
    return buffer.tobytes()

def make_test_onion():
    # 300x300 image, neutral background
    img = np.full((300, 300, 3), 240, dtype=np.uint8)
    # Onion body: round golden/copper-red
    cv2.circle(img, (150, 155), 85, (70, 110, 190), -1)
    # Natural papery streaks / concentric lines
    for r in range(40, 80, 10):
        cv2.ellipse(img, (150, 155), (r, int(r*1.1)), 0, 30, 150, (60, 95, 170), 1)
    # Root base
    cv2.circle(img, (150, 240), 8, (120, 150, 180), -1)
    img = cv2.GaussianBlur(img, (3, 3), 0)
    is_success, buffer = cv2.imencode(".jpg", img)
    return buffer.tobytes()

def make_test_apple():
    # 300x300 image, neutral background
    img = np.full((300, 300, 3), 240, dtype=np.uint8)
    # Apple body: heart/round shape with red blush over yellow-green
    cv2.circle(img, (135, 145), 75, (25, 30, 200), -1)
    cv2.circle(img, (165, 145), 75, (30, 70, 210), -1)
    cv2.ellipse(img, (150, 160), (75, 70), 0, 0, 360, (25, 40, 205), -1)
    # Natural lenticels (tiny natural skin pores)
    for x, y in [(120, 130), (140, 160), (160, 135), (170, 170), (130, 180)]:
        cv2.circle(img, (x, y), 1, (80, 110, 220), -1)
    # Stem indentation
    cv2.ellipse(img, (150, 75), (15, 8), 0, 0, 360, (20, 40, 80), -1)
    img = cv2.GaussianBlur(img, (3, 3), 0)
    is_success, buffer = cv2.imencode(".jpg", img)
    return buffer.tobytes()

def make_test_damaged():
    # 300x300 image: heavily rotting/decaying tomato with large dark necrotic lesion and gray mold
    img = np.full((300, 300, 3), 240, dtype=np.uint8)
    cv2.circle(img, (150, 150), 90, (20, 20, 180), -1)
    # Severe black rot covering significant area (>20% of surface)
    cv2.circle(img, (150, 150), 45, (15, 15, 20), -1)
    cv2.circle(img, (170, 160), 30, (25, 30, 35), -1)
    # Grayish fungal mold patch
    cv2.circle(img, (140, 140), 20, (140, 145, 140), -1)
    img = cv2.GaussianBlur(img, (3, 3), 0)
    is_success, buffer = cv2.imencode(".jpg", img)
    return buffer.tobytes()

def make_test_blurry():
    # 300x300 solid gray blurred noise with no distinguishable object
    img = np.full((300, 300, 3), 128, dtype=np.uint8)
    img = cv2.GaussianBlur(img, (35, 35), 0)
    is_success, buffer = cv2.imencode(".jpg", img)
    return buffer.tobytes()

if __name__ == "__main__":
    import sys
    sys.path.append("server/src/utils")
    from vision_inspector import analyze_crop_image

    tests = [
        ("Good Tomato", make_test_tomato(), "Tomato"),
        ("Good Potato", make_test_potato(), "Potato"),
        ("Good Onion", make_test_onion(), "Onion"),
        ("Good Apple", make_test_apple(), "Apple"),
        ("Damaged/Rotten", make_test_damaged(), "Tomato"),
        ("Blurry/Unclear", make_test_blurry(), "Tomato"),
    ]

    for name, img_bytes, crop in tests:
        res = analyze_crop_image(img_bytes, crop)
        print(f"{name} -> Grade: {res.get('grade')} | Score: {res.get('score')} | Analysis: {res.get('analysis')[:70]}...")

