"""71.JPG -> portrait.js: odamni fondan ajratadi, oq-qora ohang xaritasini tayyorlaydi.
Ishlatish: python tools/make_portrait.py ../71.JPG [preview.png]
Pastdagi nuqtalar (yuz, ko'zlar, palto) shu rasmga moslangan."""
import base64, json, sys
from pathlib import Path
import cv2, numpy as np
W, H, Y0, GW = 720, 1280, 228, 196
EYES = [(318, 553), (497, 613)]
FACE = ((405, 625), (205, 292), 19)
img = cv2.imread(sys.argv[1]); assert img.shape[:2] == (H, W)
gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
ss = lambda p, q, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - p) / (q - p), 0, 1))
blur = lambda a, s: cv2.GaussianBlur(a.astype(np.float32), (0, 0), s)
face = np.zeros((H, W), np.uint8); cv2.ellipse(face, *FACE, 0, 360, 1, -1)
# 1. ajratish
gc = np.full((H, W), cv2.GC_PR_BGD, np.uint8)
gc[gray < 95] = cv2.GC_FGD
gc[cv2.erode(face, np.ones((25, 25), np.uint8)) > 0] = cv2.GC_FGD
cv2.fillPoly(gc, [np.array([(0, 1000), (120, 900), (400, 920), (520, 1010), (600, 1080), (645, 1180), (655, 1279), (0, 1279)])], cv2.GC_FGD)
gc[:245] = cv2.GC_BGD
cv2.fillPoly(gc, [np.array([(0, 0), (260, 0), (260, 300), (120, 520), (90, 660), (0, 740)])], cv2.GC_BGD)
cv2.fillPoly(gc, [np.array([(719, 240), (719, 1279), (690, 1279), (680, 1130), (620, 1010), (640, 760), (700, 640), (690, 420)])], cv2.GC_BGD)
cv2.grabCut(img, gc, None, np.zeros((1, 65)), np.zeros((1, 65)), 6, cv2.GC_INIT_WITH_MASK)
m = np.isin(gc, (1, 3)).astype(np.uint8)
m = cv2.morphologyEx(cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8)), cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
n, lab, st, _ = cv2.connectedComponentsWithStats(m)
m = (lab == 1 + np.argmax(st[1:, 4])).astype(np.uint8)
a = blur(cv2.erode(m, np.ones((3, 3), np.uint8)), 1.5)
ring = (cv2.erode(m, np.ones((27, 27), np.uint8)) == 0) & (yy < 960) & (gray > 120) & (face == 0)
a *= 1 - blur(ring, 1.5)
a *= 1 - ss(1090, 1270, yy + 60 * ((xx - 330) / 330) ** 2)
low = ss(620, 900, yy); a *= 1 - low * (1 - ss(0, 120, xx))
# 2. ohang: yuz asl yorug'ligida, sochda faqat tolalar yorishadi
raw = gray.astype(np.float32) / 255
cla = cv2.createCLAHE(3.0, (8, 8)).apply(gray).astype(np.float32) / 255
skin = blur(cv2.erode(face, np.ones((25, 25), np.uint8)), 11)
detail = raw + .9 * (raw - blur(raw, 6))
f = np.clip((detail - .16) / .68, 0, 1)
hair = np.clip(cla * .85 + 1.3 * (cla - blur(cla, 6)) - .04, 0, .78)
f = f * skin + hair * (1 - skin)
gh = round(GW * (H - Y0) / W)
rs = lambda z: cv2.resize(z[Y0:], (GW, gh), interpolation=cv2.INTER_AREA)
g, al = rs(f), rs(a)
g = np.clip(g + .55 * (g - blur(g, 1.0)), 0, 1)
png = cv2.imencode('.png', (np.dstack([g, g, g, al]) * 255).round().astype(np.uint8))[1]
uv = lambda p: [round(p[0] / W, 4), round((p[1] - Y0) / (H - Y0), 4)]
meta = json.dumps(dict(w=GW, h=gh, eyes=[uv(p) for p in EYES], face=uv(FACE[0])))
(Path(__file__).resolve().parent.parent / 'portrait.js').write_text(f'window.PORTRAIT=Object.assign({meta},{{src:"data:image/png;base64,{base64.b64encode(png).decode()}"}});\n')
print(GW, gh, int((al > .1).sum()), 'nuqta')
if len(sys.argv) > 2: cv2.imwrite(sys.argv[2], cv2.resize((g * al * 255).astype(np.uint8), None, fx=3, fy=3, interpolation=cv2.INTER_NEAREST))
