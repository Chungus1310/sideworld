"""Draw original Sideworld seed portraits as PNGs."""
from pathlib import Path
from PIL import Image, ImageDraw

DEST = Path(__file__).resolve().parents[1] / "apps/web/public/avatars"
DEST.mkdir(parents=True, exist_ok=True)
portraits = [
    ("mara", "#e9aba0", "#bd7758", "#202737", "#293245", 0),
    ("theo", "#bccbd1", "#ddab85", "#5e473d", "#4e6570", 1),
    ("nia", "#debf84", "#ddad80", "#241f2a", "#923d48", 2),
    ("jules", "#a8bf9c", "#af6e55", "#3f2937", "#4f6957", 3),
    ("ren", "#aeb3dc", "#d3a78e", "#282735", "#354069", 1),
    ("imani", "#d8abcd", "#82503d", "#362739", "#567265", 3),
    ("ada", "#d0ba9f", "#edb797", "#7e473c", "#503f2d", 0),
    ("sol", "#afd2b5", "#ac7151", "#40362c", "#806134", 2),
    ("leena", "#e5c9ae", "#c89669", "#3d2c2a", "#715365", 0),
    ("kit", "#9badbd", "#b9866c", "#362e38", "#766255", 3),
    ("bea", "#d7b6a6", "#a8684d", "#48334a", "#52666e", 2),
    ("ezra", "#c9afd2", "#ab715a", "#4b333c", "#715752", 1),
    ("violet", "#abb9ab", "#d1a784", "#393440", "#746e8a", 3),
    ("omar", "#e9c798", "#bb8060", "#42342d", "#53674d", 1),
    ("tessa", "#b9c8e3", "#e6ad91", "#ad5f4e", "#645781", 0),
    ("dev", "#e6bc9c", "#a66b50", "#382833", "#4e6570", 2),
]
for i, (name, bg, skin, hair, top, style) in enumerate(portraits):
    img = Image.new("RGB", (192,192), bg)
    d = ImageDraw.Draw(img)
    d.ellipse((10,9,176,178),outline="#f2e4d5",width=2)
    for x,y in [(27,43),(159,63),(45,19),(167,108),(147,30)]:
        d.line((x-3,y,x+3,y),fill="#f2e4d5",width=2)
        d.line((x,y-3,x,y+3),fill="#f2e4d5",width=2)
    d.ellipse((16,133,178,244), fill=top)
    if style in (0,3):
        d.rounded_rectangle((47,45,147,153), radius=35, fill=hair)
    else:
        d.ellipse((49,35,145,134),fill=hair)
    d.rounded_rectangle((79,109,117,151),radius=11,fill=skin)
    d.ellipse((59,49,135,134),fill=skin)
    d.ellipse((53,84,69,104),fill=skin)
    d.ellipse((128,83,143,104),fill=skin)
    if style==3:
        for x,y in [(60,55),(72,39),(89,34),(107,37),(127,47),(133,59),(56,73),(139,74)]:
            d.ellipse((x-16,y-15,x+16,y+15),fill=hair)
    else:
        d.polygon([(55,78),(56,55),(71,42),(100,37),(129,51),(140,83),(115,72),(105,57),(89,72)],fill=hair)
    for x in (77,114):
        d.rounded_rectangle((x-4,88,x+4,93),radius=2,fill="#31242d")
        d.line((x-5,83,x+5,82),fill=hair,width=2)
    d.line((98,92,94,105,101,105),fill="#844e4a",width=2)
    d.arc((87,107,109,120),0,155,fill="#643d42",width=2)
    if i%5==1:
        for x in (76,115):
            d.rounded_rectangle((x-13,81,x+13,99),radius=4,outline="#383240",width=2)
        d.line((89,88,102,88),fill="#383240",width=2)
    if i%3==0:
        d.ellipse((134,103,141,110),fill="#f8d78a")
    d.line((58,162,81,147,99,155,116,147,140,162),fill="#f3dbbd",width=3)
    img.resize((96,96),Image.Resampling.LANCZOS).save(DEST / (name+".png"), optimize=True)

