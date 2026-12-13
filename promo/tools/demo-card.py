# The 1080×1920 card a demo clip sits in: night background, the game's name on top and a rounded window
# (transparent) where the recording shows through.
# usage: python demo-card.py out.png "TAG" "Title" "Subtitle"
import sys
from PIL import Image, ImageDraw, ImageFont

out, tag, title, sub = sys.argv[1:5]
W, H = 1080, 1920
X, Y, PW, PH, R = 170, 262, 740, 1600, 46
S = 2  # supersampling for smooth corners
F = 'C:/Windows/Fonts/'
font = lambda name, size: ImageFont.truetype(F + name, size)

img = Image.new('RGBA', (W * S, H * S), (10, 16, 36, 255))
d = ImageDraw.Draw(img)
# phone bezel + window
d.rounded_rectangle([(X - 10) * S, (Y - 10) * S, (X + PW + 10) * S, (Y + PH + 10) * S], radius=(R + 10) * S, fill=(5, 8, 20, 255), outline=(60, 76, 124, 255), width=2 * S)
hole = Image.new('L', (W * S, H * S), 255)
ImageDraw.Draw(hole).rounded_rectangle([X * S, Y * S, (X + PW) * S, (Y + PH) * S], radius=R * S, fill=0)
img.putalpha(hole)
img = img.resize((W, H), Image.LANCZOS)
d = ImageDraw.Draw(img)

def centered(text, f, y, fill, spacing=0):
    if spacing:
        widths = [d.textlength(ch, font=f) for ch in text]
        x = (W - (sum(widths) + spacing * (len(text) - 1))) / 2
        for ch, w in zip(text, widths):
            d.text((x, y), ch, font=f, fill=fill); x += w + spacing
    else:
        d.text(((W - d.textlength(text, font=f)) / 2, y), text, font=f, fill=fill)

centered(tag, font('segoeuib.ttf', 26), 34, (255, 179, 71, 255), spacing=7)
tf = font('seguibl.ttf', 84)
while d.textlength(title, font=tf) > W - 80: tf = font('seguibl.ttf', tf.size - 4)
centered(title, tf, 66, (251, 246, 233, 255))
sf = font('segoeui.ttf', 34)
while d.textlength(sub, font=sf) > W - 60: sf = font('segoeui.ttf', sf.size - 1)
centered(sub, sf, 186, (190, 200, 228, 255))
img.save(out)
