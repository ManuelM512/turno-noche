import sys, glob
from PIL import Image
out, pattern, cols = sys.argv[1], sys.argv[2], int(sys.argv[3])
files = sorted(glob.glob(pattern))
w, h = 300, 650
rows = (len(files) + cols - 1) // cols
sheet = Image.new('RGB', (cols * (w + 8), rows * (h + 8)), '#222')
for i, f in enumerate(files):
    im = Image.open(f).convert('RGB'); im.thumbnail((w, h))
    sheet.paste(im, ((i % cols) * (w + 8), (i // cols) * (h + 8)))
sheet.save(out, quality=85)
print(len(files), [f.split('\\')[-1].split('/')[-1] for f in files])
