"""One-off dev script: builds backend/data/seed.json from the open ByMykel/CSGO-API dataset.

Usage:
    python scripts/build_seed.py <skins.json>

The file comes from
https://raw.githubusercontent.com/ByMykel/CSGO-API/main/public/api/en/skins.json
The generated seed.json is committed, so `docker compose up` needs no internet access for data.
Images are NOT downloaded: we only store the URLs (hot-linked from the Steam CDN).

The contents of a case are taken from the "crates" list of every skin. (A collection is NOT the same
thing: e.g. The Huntsman Collection also has skins that never drop from the Huntsman case.)
"""
import json
import sys
from pathlib import Path

# crate id in the dataset -> price in virtual coins (game balance, not a real market price).
# The order matters: it becomes the order of the case ids in a fresh database.
CASES = {
    "crate-4017": 80,   # Huntsman Weapon Case
    "crate-4089": 80,   # Chroma 2 Case
    "crate-4186": 100,  # Revolver Case
    "crate-4598": 100,  # Prisma Case
    "crate-4471": 100,  # Clutch Case
    "crate-4698": 100,  # Fracture Case
    "crate-4818": 100,  # Dreams & Nightmares Case
    "crate-4846": 100,  # Recoil Case
    "crate-4880": 100,  # Revolution Case
    "crate-4904": 100,  # Kilowatt Case
}


def rarity(code, name, color, item_type="weapon", tier=None, drop_weight=None, base_price=None):
    return {"code": code, "name": name, "color": color, "item_type": item_type,
            "tier": tier, "drop_weight": drop_weight, "base_price": base_price}


# All grades are real CS2 grades. Only the four with a tier drop from the cases in this simulator;
# the others are reference data, so they have no tier, drop weight or price.
# tier 1 = lowest. drop_weight is "per 10000" like in the real game (renormalised: no knives here).
RARITIES = [
    rarity("rarity_rare_weapon", "Mil-Spec", "#4b69ff", tier=1, drop_weight=7992, base_price=20),
    rarity("rarity_mythical_weapon", "Restricted", "#8847ff", tier=2, drop_weight=1598, base_price=100),
    rarity("rarity_legendary_weapon", "Classified", "#d32ce6", tier=3, drop_weight=320, base_price=500),
    rarity("rarity_ancient_weapon", "Covert", "#eb4b4b", tier=4, drop_weight=64, base_price=3000),
    rarity("rarity_common_weapon", "Consumer Grade", "#b0c3d9"),
    rarity("rarity_uncommon_weapon", "Industrial Grade", "#5e98d9"),
    rarity("rarity_contraband_weapon", "Contraband", "#e4ae39"),
    rarity("rarity_rare_character", "Distinguished", "#4b69ff", item_type="agent"),
    rarity("rarity_mythical_character", "Exceptional", "#8847ff", item_type="agent"),
    rarity("rarity_legendary_character", "Superior", "#d32ce6", item_type="agent"),
    rarity("rarity_ancient_character", "Master", "#eb4b4b", item_type="agent"),
]


def main(skins_path):
    dataset = json.load(open(skins_path, encoding="utf-8"))
    droppable = {r["code"] for r in RARITIES if r["tier"] is not None}

    skins, cases = {}, []
    for crate_id, price in CASES.items():
        crate, in_case = None, []
        for item in dataset:
            found = next((c for c in item.get("crates") or [] if c["id"] == crate_id), None)
            # names starting with a star are knives/gloves: not simulated
            if not found or item["name"].startswith("★") or item["rarity"]["id"] not in droppable:
                continue
            crate = found
            skins.setdefault(item["id"], {
                "id": item["id"],
                "name": item["name"],
                "rarity": item["rarity"]["id"],
                "image": item["image"],
                "min_float": item["min_float"],
                "max_float": item["max_float"],
            })
            in_case.append(item["id"])
        if crate is None:
            sys.exit(f"crate {crate_id} not found in the dataset")
        cases.append({"name": crate["name"], "image": crate["image"], "price": price, "skins": in_case})

    out = {"rarities": RARITIES, "cases": cases, "skins": list(skins.values())}
    target = Path(__file__).resolve().parent.parent / "backend" / "data" / "seed.json"
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8", newline="\n")
    print(f"wrote {target}: {len(RARITIES)} rarities, {len(cases)} cases, {len(skins)} skins")


if __name__ == "__main__":
    main(sys.argv[1])
