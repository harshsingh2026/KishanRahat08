import sys, cv2, numpy as np
sys.path.append('server/src/utils')
from vision_inspector import analyze_crop_image

def test(label, img, crop):
    is_success, buf = cv2.imencode('.jpg', img, [cv2.IMWRITE_JPEG_QUALITY, 85])
    res = analyze_crop_image(buf.tobytes(), crop)
    print(label + ': ' + res['grade'] + ' (score ' + str(res['score']) + ')')

# Test 1: Red tomato on beige kitchen counter with warm light and shadow
img = np.full((600, 800, 3), (180, 170, 150), dtype=np.uint8)
cv2.ellipse(img, (400, 320), (180, 160), 0, 0, 360, (40, 50, 210), -1)
cv2.ellipse(img, (340, 260), (60, 50), 30, 0, 360, (100, 120, 240), -1)
cv2.circle(img, (400, 160), 18, (30, 140, 30), -1)
cv2.ellipse(img, (400, 470), (170, 30), 0, 0, 360, (90, 85, 75), -1)
test('Warm indoor red tomato', img, 'Tomato')

# Test 2: Tomato with phone flash (white bg, hard highlight)
img2 = np.full((600, 800, 3), (220, 220, 210), dtype=np.uint8)
cv2.circle(img2, (400, 300), 190, (35, 45, 215), -1)
cv2.circle(img2, (330, 230), 55, (200, 210, 250), -1)
cv2.circle(img2, (400, 112), 20, (40, 160, 40), -1)
test('Flash lit white bg tomato', img2, 'Tomato')

# Test 3: Tomato on dark soil/earth background
img3 = np.full((600, 800, 3), (40, 60, 80), dtype=np.uint8)
cv2.circle(img3, (400, 300), 190, (35, 45, 215), -1)
cv2.circle(img3, (340, 245), 50, (90, 110, 240), -1)
test('Dark soil background tomato', img3, 'Tomato')

# Test 4: Tomato held in hand
img4 = np.full((600, 800, 3), (120, 100, 90), dtype=np.uint8)
cv2.ellipse(img4, (300, 420), (400, 80), 0, 0, 360, (80, 80, 120), -1)
cv2.circle(img4, (400, 280), 170, (35, 45, 215), -1)
test('Tomato held in hand', img4, 'Tomato')

# Test 5: Multiple tomatoes in a wooden tray
img5 = np.full((600, 800, 3), (165, 140, 115), dtype=np.uint8)
for cx, cy in [(200, 200), (400, 200), (600, 200), (300, 380), (500, 380)]:
    cv2.circle(img5, (cx, cy), 110, (35, 45, 215), -1)
    cv2.circle(img5, (cx-40, cy-40), 25, (90, 110, 240), -1)
test('Multiple tomatoes in tray', img5, 'Tomato')

# Test 6: Fresh potato on cutting board
img6 = np.full((500, 600, 3), (100, 150, 175), dtype=np.uint8)
cv2.ellipse(img6, (300, 250), (160, 115), 15, 0, 360, (90, 140, 185), -1)
cv2.circle(img6, (280, 225), 5, (60, 100, 130), -1)
test('Fresh potato on cutting board', img6, 'Potato')

# Test 7: Fresh Apple under store lighting
img7 = np.full((500, 500, 3), (200, 200, 200), dtype=np.uint8)
cv2.circle(img7, (250, 260), 160, (25, 35, 210), -1)
cv2.circle(img7, (190, 200), 45, (140, 160, 240), -1)
cv2.circle(img7, (250, 102), 18, (30, 150, 30), -1)
test('Fresh Apple under store light', img7, 'Apple')

# Test 8: Onion in farmer hand outdoors
img8 = np.full((400, 400, 3), (55, 80, 110), dtype=np.uint8)
cv2.circle(img8, (200, 200), 120, (45, 90, 175), -1)
test('Fresh Onion on dark bg', img8, 'Onion')

print('Done.')
