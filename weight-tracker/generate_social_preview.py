"""Generate the static link preview with Pillow and resvg-py."""

from io import BytesIO
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont
import resvg_py

HERE = Path(__file__).resolve().parent
GREEN = "#31765a"
INK = "#253e32"
MUTED = "#768078"
PAPER = "#f6f7f2"


def font(size, bold=False):
    for path in (
        Path("/System/Library/Fonts/Supplemental") / ("Arial Bold.ttf" if bold else "Arial.ttf"),
        Path("/usr/share/fonts/truetype/dejavu") / ("DejaVuSans-Bold.ttf" if bold else "DejaVuSans.ttf"),
    ):
        if path.exists():
            return ImageFont.truetype(str(path), size)
    raise FileNotFoundError("Install Arial or DejaVu fonts to generate the preview.")


def generate(destination=HERE / "social-preview.png"):
    image = Image.new("RGB", (1200, 630), PAPER)
    draw = ImageDraw.Draw(image)
    icon = resvg_py.svg_to_bytes(svg_string=(HERE / "icon.svg").read_text(), width=56, height=56)
    with Image.open(BytesIO(icon)) as rendered:
        mark = rendered.convert("RGBA")
        image.paste(mark, (56, 48), mark)
    draw.text((128, 50), "Weight Tracker", font=font(28, True), fill=INK)
    draw.text((129, 85), "A little progress, every day.", font=font(14), fill=MUTED)
    draw.text((56, 164), "YOUR PERSONAL JOURNAL", font=font(14, True), fill=GREEN)
    draw.text((52, 212), "Small steps.", font=font(58, True), fill=INK)
    draw.text((52, 284), "A clearer picture.", font=font(50, True), fill=INK)
    draw.text((56, 388), "Daily check-ins. Meaningful averages.", font=font(22), fill=MUTED)
    draw.text((56, 425), "Encrypted before saving to your account.", font=font(20), fill=MUTED)
    draw.rounded_rectangle((56, 510, 343, 562), radius=10, fill=GREEN)
    draw.text((78, 526), "One check-in at a time", font=font(20, True), fill="white")
    draw.text((56, 592), "ALPHADYN APPS", font=font(12, True), fill=MUTED)

    draw.text((620, 55), "YOUR JOURNAL", font=font(13, True), fill=GREEN)
    draw.text((620, 80), "One check-in at a time.", font=font(24, True), fill=INK)
    draw.rounded_rectangle((620, 135, 944, 454), radius=16, fill="white", outline="#e4e8e0", width=2)
    draw.text((641, 154), "YOUR JOURNEY", font=font(11, True), fill=GREEN)
    draw.text((641, 178), "Weight over time", font=font(21, True), fill=INK)
    draw.text((641, 217), "Daily mean", font=font(13), fill=MUTED)
    for y in (258, 303, 348, 393):
        draw.line((641, y, 923, y), fill="#e8ede8", width=2)
    points = [(650, 265), (690, 283), (730, 275), (770, 312), (810, 304), (850, 344), (915, 377)]
    draw.polygon([points[0], *points, (915, 393), (650, 393)], fill="#edf4ea")
    draw.line(points, fill=GREEN, width=3, joint="curve")
    for x, y in points:
        draw.ellipse((x - 4, y - 4, x + 4, y + 4), fill=GREEN, outline="white", width=2)
    draw.text((641, 416), "ILLUSTRATIVE DAILY AVERAGES", font=font(9), fill=MUTED)

    draw.rounded_rectangle((960, 135, 1144, 454), radius=16, fill="white", outline="#e4e8e0", width=2)
    draw.text((978, 154), "A MOMENT FOR YOU", font=font(10, True), fill=GREEN)
    draw.text((978, 179), "Daily check-in", font=font(18, True), fill=INK)
    draw.text((978, 225), "Date", font=font(12, True), fill=MUTED)
    draw.rounded_rectangle((978, 247, 1126, 282), radius=7, outline="#dfe5dc", width=1)
    draw.text((989, 256), "Today", font=font(13), fill=INK)
    draw.text((978, 299), "Weight", font=font(12, True), fill=MUTED)
    draw.rounded_rectangle((978, 321, 1126, 356), radius=7, outline="#dfe5dc", width=1)
    draw.text((989, 330), "180 lb", font=font(13), fill=INK)
    draw.rounded_rectangle((978, 382, 1126, 420), radius=7, fill=GREEN)
    draw.text((994, 393), "Save check-in", font=font(13, True), fill="white")

    for left, label, value in ((620, "Latest average", "180.0 lb"),
                               (798, "Period change", "-2.0 lb"),
                               (976, "Days checked in", "7")):
        draw.rounded_rectangle((left, 472, left + 168, 582), radius=14, fill="white", outline="#e4e8e0", width=2)
        draw.text((left + 14, 491), label, font=font(12), fill=MUTED)
        draw.text((left + 14, 523), value, font=font(23, True), fill=INK)
    image.save(destination, format="PNG", optimize=True)
    print(f"Wrote {destination} (1200x630)")


if __name__ == "__main__":
    generate()
