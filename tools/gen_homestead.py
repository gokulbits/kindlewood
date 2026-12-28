"""Adds Farming, Cooking, Herbalism and Brewing to the game data.

Writes into src/data/{skills,items,recipes,upgrades,buildings}.json. Safe to rerun: it drops
anything it added before and writes it again.
"""
import json
import os

DATA = os.path.join(os.path.dirname(__file__), "..", "src", "data")
NEW_SKILLS = {"farming", "cooking", "herbalism", "brewing"}


def load(name):
    with open(os.path.join(DATA, name), encoding="utf-8") as f:
        return json.load(f)


def save(name, data):
    with open(os.path.join(DATA, name), "w", encoding="utf-8", newline="\n") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)
        f.write("\n")


LEVELS = [1, 6, 12, 20, 30, 42, 55, 70, 85]
NODE_XP = [5, 7, 10, 13, 17, 21, 26, 32, 40]
# a crop's XP over its growing time must rise with each crop, or wheat is the best XP at every level
CROP_XP = [5, 7, 11, 16, 22, 28, 37, 47, 60]

CROPS = [
    # id, name, colour, value, seconds to grow
    ("wheat", "Wheat", "#e4c25a", 1.5, 40),
    ("carrot", "Carrot", "#ee8a2e", 4, 55),
    ("potato", "Potato", "#b98d55", 10, 86),
    ("pumpkin", "Pumpkin", "#e9762b", 28, 124),
    ("sunberry", "Sunberry", "#f4d03f", 85, 168),
    ("emberpepper", "Emberpepper", "#d8342a", 250, 212),
    ("frostmelon", "Frostmelon", "#9fd8e8", 750, 279),
    ("starbean", "Starbean", "#a58cf0", 2300, 353),
    ("heartroot", "Heartroot", "#c93a5a", 6900, 450),
]

HERBS = [
    ("mint", "Mint", "#5fd08a", 1.5),
    ("sage", "Sage", "#9bb59a", 4),
    ("lavender", "Lavender", "#a487e0", 10),
    ("moonpetal", "Moonpetal", "#dfe6ff", 28),
    ("emberroot", "Emberroot", "#e2602a", 85),
    ("frostcap", "Frostcap", "#8fd0f0", 250),
    ("glowshroom", "Glowshroom", "#b8f05a", 750),
    ("starbloom", "Starbloom", "#c6a0ff", 2300),
    ("heartvine", "Heartvine", "#e0406a", 6900),
]

MIN = 60
MEALS = [
    # id, name, level, inputs, value, heal, xp, colour, buff seconds, buff effects, buff text
    ("grilled_sunfish", "Grilled Sunfish", 1, {"sunfish": 2}, 6, 16, 6, "#e9a84e", 5 * MIN,
     [{"type": "xpMult", "skill": "combat", "add": 0.1}]),
    ("wheat_bread", "Wheat Bread", 5, {"wheat": 4}, 9, 20, 9, "#d9a85a", 5 * MIN,
     [{"type": "xpMult", "add": 0.05}]),
    ("trout_stew", "Trout Stew", 10, {"trout": 2, "carrot": 2}, 24, 45, 16, "#c9773a", 5 * MIN,
     [{"type": "maxHpAdd", "add": 30}]),
    ("potato_bake", "Potato Bake", 16, {"potato": 3, "salmon": 1}, 60, 80, 26, "#d8b06a", 5 * MIN,
     [{"type": "defenseAdd", "add": 4}]),
    ("pumpkin_pie", "Pumpkin Pie", 24, {"pumpkin": 3, "wheat": 4}, 140, 140, 40, "#e58a3a", 5 * MIN,
     [{"type": "xpMult", "add": 0.1}]),
    ("pike_skewers", "Pike Skewers", 33, {"pike": 2, "sunberry": 2}, 360, 260, 60, "#c8644a", 5 * MIN,
     [{"type": "attackMult", "add": 0.15}]),
    ("eel_curry", "Eel Curry", 44, {"mud_eel": 2, "emberpepper": 2}, 950, 480, 90, "#d2552c", 5 * MIN,
     [{"type": "attackMult", "add": 0.25}, {"type": "dropMult", "add": 0.1}]),
    ("frost_feast", "Frost Feast", 58, {"silverfin": 2, "frostmelon": 2}, 2800, 900, 130, "#9cd6e6", 5 * MIN,
     [{"type": "maxHpAdd", "add": 300}, {"type": "regenMult", "add": 0.5}]),
    ("starlit_platter", "Starlit Platter", 72, {"glowfin": 2, "starbean": 2}, 8500, 1700, 180, "#b49cf2", 5 * MIN,
     [{"type": "xpMult", "add": 0.25}]),
    ("heartroot_banquet", "Heartroot Banquet", 88, {"stormray": 2, "heartroot": 2}, 26000, 3200, 250, "#c8405e", 5 * MIN,
     [{"type": "globalMult", "add": 0.15}]),
]

POTIONS = [
    ("mint_tonic", "Mint Tonic", 1, {"mint": 2}, 7, 6, "#6fe0a0", 3 * MIN,
     [{"type": "xpMult", "add": 0.15}]),
    ("sage_draught", "Sage Draught", 6, {"sage": 2, "wheat": 2}, 20, 9, "#a6c79e", 3 * MIN,
     [{"type": "yieldMult", "add": 0.2}]),
    ("lavender_calm", "Lavender Calm", 12, {"lavender": 2, "carrot": 2}, 50, 14, "#b293ee", 5 * MIN,
     [{"type": "autoRateMult", "add": 0.25}]),
    ("moonpetal_elixir", "Moonpetal Elixir", 20, {"moonpetal": 2, "potato": 2}, 130, 22, "#e6ecff", 5 * MIN,
     [{"type": "sellMult", "add": 0.25}]),
    ("ember_brew", "Ember Brew", 30, {"emberroot": 2, "pumpkin": 1}, 380, 34, "#f0703a", 5 * MIN,
     [{"type": "attackMult", "add": 0.3}]),
    ("frost_tonic", "Frost Tonic", 42, {"frostcap": 2, "sunberry": 2}, 1100, 50, "#9ad8f4", 5 * MIN,
     [{"type": "yieldMult", "add": 0.4}]),
    ("glow_draught", "Glow Draught", 55, {"glowshroom": 2, "emberpepper": 1}, 3300, 72, "#c4f46a", 5 * MIN,
     [{"type": "xpMult", "add": 0.5}]),
    ("star_elixir", "Star Elixir", 70, {"starbloom": 2, "frostmelon": 1}, 10000, 100, "#cfaeff", 5 * MIN,
     [{"type": "sellMult", "add": 0.75}]),
    ("heartvine_philter", "Heartvine Philter", 85, {"heartvine": 2, "starbean": 1}, 30000, 140, "#ea4f78", 5 * MIN,
     [{"type": "globalMult", "add": 0.3}]),
]


def gather_unlocks(skill, worker, workers, faster):
    rows = [
        (1, f"Room for 1 {worker}", [{"type": "helperSlots", "skill": skill, "add": 1}]),
        (3, "+10% yield", [{"type": "yieldMult", "skill": skill, "add": 0.1}]),
        (8, f"Room for 1 more {worker}", [{"type": "helperSlots", "skill": skill, "add": 1}]),
        (12, "+1 per click", [{"type": "clickPower", "skill": skill, "add": 1}]),
        (15, f"{faster} 15% faster", [{"type": "autoRateMult", "skill": skill, "add": 0.15}]),
        (18, f"Room for 1 more {worker}", [{"type": "helperSlots", "skill": skill, "add": 1}]),
        (25, "+25% yield", [{"type": "yieldMult", "skill": skill, "add": 0.25}]),
        (30, f"Room for 1 more {worker}", [{"type": "helperSlots", "skill": skill, "add": 1}]),
        (35, f"{faster} 25% faster", [{"type": "autoRateMult", "skill": skill, "add": 0.25}]),
        (45, f"Room for 1 more {worker}", [{"type": "helperSlots", "skill": skill, "add": 1}]),
        (48, "+3 per click", [{"type": "clickPower", "skill": skill, "add": 3}]),
        (60, f"Room for 1 more {worker}", [{"type": "helperSlots", "skill": skill, "add": 1}]),
        (63, "+50% yield", [{"type": "yieldMult", "skill": skill, "add": 0.5}]),
        (75, f"Room for 1 more {worker}", [{"type": "helperSlots", "skill": skill, "add": 1}]),
        (78, "+20% XP in this skill", [{"type": "xpMult", "skill": skill, "add": 0.2}]),
        (90, f"Room for 1 more {worker}", [{"type": "helperSlots", "skill": skill, "add": 1}]),
        (92, f"{faster} 50% faster", [{"type": "autoRateMult", "skill": skill, "add": 0.5}]),
        (99, "Mastery: double yield", [{"type": "yieldMult", "skill": skill, "add": 1}]),
    ]
    return [{"level": l, "text": t, "effects": e} for l, t, e in rows]


def craft_unlocks(skill, worker, place, quality_word):
    rows = [
        (1, f"Room for 1 {worker}", [{"type": "helperSlots", "skill": skill, "add": 1}]),
        (5, "+1 craft per click", [{"type": "clickPower", "skill": skill, "add": 1}]),
        (9, f"Bigger {place}: room for 1 more {worker}", [{"type": "helperSlots", "skill": skill, "add": 1}]),
        (14, f"{quality_word} sell for 10% more", [{"type": "qualityMult", "skill": skill, "add": 0.1}]),
        (20, f"Bigger {place}: room for 1 more {worker}", [{"type": "helperSlots", "skill": skill, "add": 1}]),
        (24, f"{worker.capitalize()}s work 20% faster", [{"type": "autoRateMult", "skill": skill, "add": 0.2}]),
        (32, f"Bigger {place}: room for 1 more {worker}", [{"type": "helperSlots", "skill": skill, "add": 1}]),
        (38, f"{quality_word} sell for 20% more", [{"type": "qualityMult", "skill": skill, "add": 0.2}]),
        (45, "+2 crafts per click", [{"type": "clickPower", "skill": skill, "add": 2}]),
        (47, f"Bigger {place}: room for 1 more {worker}", [{"type": "helperSlots", "skill": skill, "add": 1}]),
        (56, f"{worker.capitalize()}s work 35% faster", [{"type": "autoRateMult", "skill": skill, "add": 0.35}]),
        (61, f"Bigger {place}: room for 1 more {worker}", [{"type": "helperSlots", "skill": skill, "add": 1}]),
        (70, f"{quality_word} sell for 40% more", [{"type": "qualityMult", "skill": skill, "add": 0.4}]),
        (76, f"Bigger {place}: room for 1 more {worker}", [{"type": "helperSlots", "skill": skill, "add": 1}]),
        (85, "+20% XP in this skill", [{"type": "xpMult", "skill": skill, "add": 0.2}]),
        (91, f"Bigger {place}: room for 1 more {worker}", [{"type": "helperSlots", "skill": skill, "add": 1}]),
        (99, f"Mastery: {quality_word.lower()} sell for double", [{"type": "qualityMult", "skill": skill, "add": 1}]),
    ]
    return [{"level": l, "text": t, "effects": e} for l, t, e in rows]


def main():
    skills = [s for s in load("skills.json") if s["id"] not in NEW_SKILLS]
    items = load("items.json")
    recipes = [r for r in load("recipes.json") if r["skill"] not in NEW_SKILLS]
    upgrades = load("upgrades.json")
    buildings = load("buildings.json")

    new_items = set()
    for (cid, name, col, val, grow) in CROPS:
        new_items.add(cid)
    for h in HERBS:
        new_items.add(h[0])
    for m in MEALS:
        new_items.add(m[0])
    for p in POTIONS:
        new_items.add(p[0])
    items = [i for i in items if i["id"] not in new_items]

    # farming: crops grow in plots, so each node carries its growing time
    farming = {
        "id": "farming", "name": "Farming",
        "hint": "Plant crops in the field and harvest them when they ripen. Farmhands harvest and replant for you; without them, ripe crops wait for you.",
        "kind": "gathering", "verb": "Harvest", "color": "#c9a23a", "workerName": "Farmhand",
        "requires": {"building": "farmstead"},
        "station": {"kind": "field", "x": -30, "y": 520},
        "nodes": [], "unlocks": gather_unlocks("farming", "farmhand", "farmhands", "Crops grow"), "synergy": [],
    }
    for lvl, xp, (cid, name, col, val, grow) in zip(LEVELS, CROP_XP, CROPS):
        farming["nodes"].append({"id": cid, "name": name, "level": lvl, "item": cid, "xp": xp, "color": col, "grow": grow, "yield": 6})
        items.append({"id": cid, "name": name, "kind": "resource", "category": "crops", "value": val, "color": col})

    herbalism = {
        "id": "herbalism", "name": "Herbalism",
        "hint": "Pick herbs in the meadow, two to a bunch. The Brewery turns them into potions.",
        "kind": "gathering", "verb": "Pick", "color": "#7fcf6a", "workerName": "Herbalist",
        "requires": {"building": "herb_garden"},
        "station": {"kind": "meadow", "x": 0, "y": 40},
        "nodes": [], "unlocks": gather_unlocks("herbalism", "herbalist", "herbalists", "Herbalists work"), "synergy": [],
    }
    # herbs come up two to a pick, and pay a little more XP, so the meadow keeps pace with the brewery
    for lvl, xp, (hid, name, col, val) in zip(LEVELS, NODE_XP, HERBS):
        herbalism["nodes"].append({"id": hid, "name": name, "level": lvl, "item": hid, "xp": round(xp * 1.3), "color": col, "yield": 2})
        items.append({"id": hid, "name": name, "kind": "resource", "category": "herbs", "value": val, "color": col})

    cooking = {
        "id": "cooking", "name": "Cooking",
        "hint": "Cook fish and crops into meals. Meals heal far more than raw fish in fights, and eating one from Stock gives a short boost.",
        "kind": "production", "verb": "Cook", "color": "#e0884a", "workerName": "Cook",
        "requires": {"building": "kitchen"},
        "station": {"kind": "hearth", "x": 1200, "y": 450},
        "unlocks": craft_unlocks("cooking", "cook", "kitchen", "Meals"),
        "synergy": [{"skill": "cooking", "perLevel": 0.01}, {"skill": "farming", "perLevel": 0.004}],
    }
    for (mid, name, lvl, ins, val, heal, xp, col, secs, eff) in MEALS:
        items.append({"id": mid, "name": name, "kind": "product", "category": "meals", "value": val, "color": col, "heal": heal,
                      "buff": {"seconds": secs, "effects": eff}})
        recipes.append({"id": mid, "skill": "cooking", "level": lvl, "inputs": ins, "output": {"item": mid, "qty": 1}, "xp": xp})

    brewing = {
        "id": "brewing", "name": "Brewing",
        "hint": "Brew herbs into potions. Drink one from Stock for a boost that counts down while you play.",
        "kind": "production", "verb": "Brew", "color": "#a07ee0", "workerName": "Brewer",
        "requires": {"building": "brewhouse"},
        "station": {"kind": "cauldron", "x": 1200, "y": 40},
        "unlocks": craft_unlocks("brewing", "brewer", "brewery", "Potions"),
        "synergy": [{"skill": "brewing", "perLevel": 0.01}, {"skill": "herbalism", "perLevel": 0.004}],
    }
    for (pid, name, lvl, ins, val, xp, col, secs, eff) in POTIONS:
        items.append({"id": pid, "name": name, "kind": "product", "category": "potions", "value": val, "color": col,
                      "buff": {"seconds": secs, "effects": eff}})
        recipes.append({"id": pid, "skill": "brewing", "level": lvl, "inputs": ins, "output": {"item": pid, "qty": 1}, "xp": round(xp * 1.25)})

    # keep combat last so the skill strip reads gather, make, fight
    combat = [s for s in skills if s["id"] == "combat"]
    rest = [s for s in skills if s["id"] != "combat"]
    gathering = [s for s in rest if s["kind"] == "gathering"] + [farming, herbalism]
    production = [s for s in rest if s["kind"] == "production"] + [cooking, brewing]
    save("skills.json", gathering + production + combat)
    save("items.json", items)
    save("recipes.json", recipes)

    new_up = {
        "sharp_hoe": {"name": "Sharp Hoe", "desc": "Each tap on the field brings the crops on faster.",
                      "baseCost": 300, "costGrowth": 1.55, "requires": {"skill": "farming", "level": 1},
                      "effects": [{"type": "clickPower", "skill": "farming", "add": 1}]},
        "farmhand": {"name": "Hire a Farmhand", "desc": "Harvests and replants the plots, even while you're away, and helps them grow faster. Farming levels open more slots.",
                     "baseCost": 900, "costGrowth": 3.2, "slotSkill": "farming",
                     "requires": {"skill": "farming", "level": 1}, "effects": [{"type": "autoRate", "skill": "farming", "add": 0.2}]},
        "iron_skillet": {"name": "Iron Skillet", "desc": "+1 dish per click, while ingredients last.",
                         "baseCost": 1500, "costGrowth": 1.55, "requires": {"skill": "cooking", "level": 1},
                         "effects": [{"type": "clickPower", "skill": "cooking", "add": 1}]},
        "kitchen_hand": {"name": "Hire a Cook", "desc": "+0.2 dishes per second on the selected recipe, while ingredients last. Cooking levels open more slots.",
                         "baseCost": 3000, "costGrowth": 3.2, "slotSkill": "cooking",
                         "requires": {"skill": "cooking", "level": 1}, "effects": [{"type": "autoRate", "skill": "cooking", "add": 0.2}]},
        "gathering_basket": {"name": "Gathering Basket", "desc": "+1 bunch of herbs per click.",
                             "baseCost": 1200, "costGrowth": 1.55, "requires": {"skill": "herbalism", "level": 1},
                             "effects": [{"type": "clickPower", "skill": "herbalism", "add": 1}]},
        "herbalist": {"name": "Hire a Herbalist", "desc": "+0.2 picks per second in the herb garden. Herbalism levels open more slots.",
                      "baseCost": 3000, "costGrowth": 3.2, "slotSkill": "herbalism",
                      "requires": {"skill": "herbalism", "level": 1}, "effects": [{"type": "autoRate", "skill": "herbalism", "add": 0.2}]},
        "long_ladle": {"name": "Long Ladle", "desc": "+1 brew per click, while ingredients last.",
                       "baseCost": 6000, "costGrowth": 1.55, "requires": {"skill": "brewing", "level": 1},
                       "effects": [{"type": "clickPower", "skill": "brewing", "add": 1}]},
        "brewer": {"name": "Hire a Brewer", "desc": "+0.2 brews per second on the selected recipe, while ingredients last. Brewing levels open more slots.",
                   "baseCost": 12000, "costGrowth": 3.2, "slotSkill": "brewing",
                   "requires": {"skill": "brewing", "level": 1}, "effects": [{"type": "autoRate", "skill": "brewing", "add": 0.2}]},
    }
    upgrades = [u for u in upgrades if u["id"] not in new_up]
    for uid, u in new_up.items():
        upgrades.append({"id": uid, **u})
    save("upgrades.json", upgrades)

    new_b = [
        {"id": "farmstead", "name": "Farmstead", "desc": "A few plots by the camp. Unlocks Farming.",
         "gold": 800, "items": {"birch_plank": 6, "copper_ore": 15},
         "unlocksSkill": "farming", "goldGrowth": 1, "itemGrowth": 1, "maxLevel": 1, "effects": []},
        {"id": "kitchen", "name": "Camp Kitchen", "desc": "A stove and a long table. Unlocks Cooking: meals that give the camp a boost.",
         "gold": 2000, "items": {"copper_bar": 6, "wheat": 20},
         "unlocksSkill": "cooking", "goldGrowth": 1, "itemGrowth": 1, "maxLevel": 1, "effects": []},
        {"id": "herb_garden", "name": "Herb Garden", "desc": "Beds of wild herbs. Unlocks Herbalism, the first step to potions.",
         "gold": 4500, "items": {"birch_plank": 10, "wheat": 30},
         "unlocksSkill": "herbalism", "goldGrowth": 1, "itemGrowth": 1, "maxLevel": 1, "effects": []},
        {"id": "brewhouse", "name": "Brewery", "desc": "Copper stills and shelves of bottles. Unlocks Brewing: potions that give the camp a boost.",
         "gold": 6500, "items": {"copper_bar": 15, "mint": 30},
         "unlocksSkill": "brewing", "goldGrowth": 1, "itemGrowth": 1, "maxLevel": 1, "effects": []},
        # planks and bars rather than wheat: once better crops open nobody's growing wheat any more
        {"id": "fields", "name": "More Fields", "desc": "+1 farm plot per level.",
         "gold": 1500, "items": {"pine_plank": 15, "copper_bar": 4},
         "goldGrowth": 3, "itemGrowth": 1.8, "maxLevel": 8, "effects": [{"type": "farmPlots", "add": 1}]},
        {"id": "trail_lodge", "name": "Trail Lodge", "desc": "+1 crew for trips per level.",
         "gold": 6000, "items": {"oak_plank": 20, "iron_bar": 6},
         "goldGrowth": 4, "itemGrowth": 2, "maxLevel": 2, "effects": [{"type": "expeditionSlots", "add": 1}]},
    ]
    ids = {b["id"] for b in new_b}
    buildings = [b for b in buildings if b["id"] not in ids]
    # skill unlocks slot in by cost so the Build list stays in order
    buildings += new_b
    buildings.sort(key=lambda b: (0 if b.get("unlocksSkill") else 1, b["gold"]))
    save("buildings.json", buildings)
    print("skills", len(gathering + production + combat), "items", len(items), "recipes", len(recipes))


if __name__ == "__main__":
    main()
