import csv
import json
import re
from pathlib import Path

root = Path(__file__).resolve().parents[1]
web_public = root / "web" / "public"
web_public.mkdir(parents=True, exist_ok=True)

cameras = []
with (root / "satfov" / "data" / "equipment" / "cameras.csv").open(
    newline="", encoding="utf-8"
) as fh:
    for row in csv.DictReader(line for line in fh if line.strip() and not line.lstrip().startswith("#")):
        cameras.append({
            "id": f"{row['manufacturer']} {row['model']}",
            "manufacturer": row["manufacturer"],
            "model": row["model"],
            "category": row.get("category", ""),
            "colour": row.get("colour", ""),
            "sensor": row.get("sensor", ""),
            "width_px": int(float(row["width_px"])),
            "height_px": int(float(row["height_px"])),
            "pixel_um": float(row["pixel_um"]),
            "user": False,
        })
(web_public / "cameras.json").write_text(json.dumps(cameras), encoding="utf-8")

TYPE_NAMES = {
    "*": "star", "**": "double star", "*Ass": "stellar association",
    "OCl": "open cluster", "GCl": "globular cluster", "Cl+N": "cluster + nebula",
    "G": "galaxy", "GPair": "galaxy pair", "GTrpl": "galaxy triplet",
    "GGroup": "galaxy group", "PN": "planetary nebula", "HII": "HII region",
    "DrkN": "dark nebula", "EmN": "emission nebula", "Neb": "nebula",
    "RfN": "reflection nebula", "SNR": "supernova remnant",
}

def ra_deg(value):
    h, m, s = (float(v) for v in value.split(":"))
    return 15 * (h + m / 60 + s / 3600)

def dec_deg(value):
    sign = -1 if value.strip().startswith("-") else 1
    d, m, s = (float(v) for v in value.strip().lstrip("+-").split(":"))
    return sign * (d + m / 60 + s / 3600)

targets = []
for fname in ("NGC.csv", "addendum.csv"):
    path = root / "satfov" / "data" / "openngc" / fname
    with path.open(newline="", encoding="utf-8") as fh:
        for row in csv.DictReader(fh, delimiter=";"):
            name = row.get("Name") or row.get("name")
            ra = row.get("RA")
            dec = row.get("Dec")
            if not name or not ra or not dec:
                continue
            messier = row.get("M")
            common = [x.strip() for x in (row.get("Common names") or "").split(",") if x.strip()]
            pretty = re.sub(r"^([A-Za-z]+)0*(\d.*)$", r"\1 \2", name)
            if messier:
                label = f"M{int(float(messier))}"
            else:
                label = pretty
            targets.append({
                "name": name,
                "label": label,
                "ra_deg": ra_deg(ra),
                "dec_deg": dec_deg(dec),
                "type": TYPE_NAMES.get(row.get("Type", ""), row.get("Type", "")),
                "constellation": row.get("Const", ""),
                "common_names": common,
            })
(web_public / "targets.json").write_text(json.dumps(targets), encoding="utf-8")
