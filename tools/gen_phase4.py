"""Writes relics, trials, achievements, calendar and deep tier data into src/data.

Usage: python tools/gen_phase4.py [out_dir]   (run with PYTHONIOENCODING=utf-8 on Windows)
"""
import json, sys, os

out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), "..", "src", "data")

def dump(name, data):
    with open(os.path.join(out, name), "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)
        f.write("\n")

# ---------- relics ----------
relics = {
    "dropChance": 0.0012,
    "tierChance": 0.25,
    "maxOwned": 60,
    "baseSlots": 3,
    "achievementsPerSlot": 15,
    "maxLevel": 10,
    "levelBonus": 0.1,
    "upgradeDust": 4,
    "upgradeGrowth": 1.55,
    "fuseCount": 3,
    "rarities": [
        {"id": "common", "name": "Common", "color": "#b9ad98", "mult": 1, "weight": 600, "stats": 1, "dust": 2},
        {"id": "uncommon", "name": "Uncommon", "color": "#86d16c", "mult": 1.6, "weight": 250, "stats": 2, "dust": 5},
        {"id": "rare", "name": "Rare", "color": "#62aef5", "mult": 2.5, "weight": 110, "stats": 2, "dust": 14},
        {"id": "epic", "name": "Epic", "color": "#c98bff", "mult": 4, "weight": 34, "stats": 3, "dust": 40},
        {"id": "legendary", "name": "Legendary", "color": "#ffb54a", "mult": 6.5, "weight": 6, "stats": 4, "dust": 120},
    ],
    "kinds": [
        {"id": "lantern_shard", "name": "Lantern Shard", "color": "#ffcf7a", "primary": "xp_all"},
        {"id": "root_knot", "name": "Root Knot", "color": "#8fbf6a", "primary": "yield_skill", "skill": "forestry"},
        {"id": "vein_compass", "name": "Vein Compass", "color": "#c6a27a", "primary": "yield_skill", "skill": "mining"},
        {"id": "tide_pearl", "name": "Tide Pearl", "color": "#9fd6e8", "primary": "yield_skill", "skill": "fishing"},
        {"id": "plane_iron", "name": "Plane Iron", "color": "#d7b98c", "primary": "quality", "skill": "joinery"},
        {"id": "anvil_charm", "name": "Anvil Charm", "color": "#e08a5a", "primary": "quality", "skill": "smithing"},
        {"id": "war_horn", "name": "War Horn", "color": "#e46a5a", "primary": "attack"},
        {"id": "moss_idol", "name": "Moss Idol", "color": "#6fae8a", "primary": "helpers_skill"},
        {"id": "owl_feather", "name": "Owl Feather", "color": "#d9cfb8", "primary": "drops"},
        {"id": "coin_of_ash", "name": "Coin of Ash", "color": "#f0d070", "primary": "sell"},
        {"id": "star_seed", "name": "Star Seed", "color": "#b8a0ff", "primary": "yield_all"},
        {"id": "hearth_stone", "name": "Hearth Stone", "color": "#ff9a5a", "primary": "relic_find"},
    ],
    # skills: which skills a skill-bound stat can roll for
    "stats": [
        {"id": "yield_skill", "type": "yieldMult", "skills": "gathering", "base": 0.06, "weight": 10, "label": "{skill} yield"},
        {"id": "yield_all", "type": "yieldMult", "base": 0.025, "weight": 4, "label": "all yields"},
        {"id": "helpers_skill", "type": "autoRateMult", "skills": "worked", "base": 0.05, "weight": 8, "label": "{skill} helper speed"},
        {"id": "xp_skill", "type": "xpMult", "skills": "all", "base": 0.06, "weight": 8, "label": "{skill} XP"},
        {"id": "xp_all", "type": "xpMult", "base": 0.025, "weight": 4, "label": "all XP"},
        {"id": "sell", "type": "sellMult", "base": 0.03, "weight": 5, "label": "sell prices"},
        {"id": "quality", "type": "qualityMult", "skills": "production", "base": 0.04, "weight": 5, "label": "{skill} quality"},
        {"id": "attack", "type": "attackMult", "base": 0.05, "weight": 6, "label": "attack"},
        {"id": "hp", "type": "maxHpAdd", "base": 12, "weight": 5, "label": "max HP", "flat": True},
        {"id": "defense", "type": "defenseAdd", "base": 2, "weight": 4, "label": "defense", "flat": True},
        {"id": "drops", "type": "dropMult", "base": 0.05, "weight": 4, "label": "rare drop rate"},
        {"id": "relic_find", "type": "relicFind", "base": 0.05, "weight": 3, "label": "relic find"},
        {"id": "click", "type": "clickPower", "skills": "gathering", "base": 1, "weight": 4, "label": "per {skill} tap", "flat": True},
        {"id": "offline", "type": "offlineCapHours", "base": 0.2, "weight": 1, "label": "h offline cap", "flat": True},
        {"id": "global", "type": "globalMult", "base": 0.01, "weight": 1, "label": "everything"},
    ],
}
dump("relics.json", relics)

# ---------- trials ----------
# levels and kills have a ceiling (99 a skill, a fight every second and a half), so those trials
# have a last tier that still fits under it. Gold and crafts grow with the camp and never run out
trials = {
    "unlockRekindles": 1,
    "trials": [
        {"id": "bare_hands", "name": "Bare Hands", "desc": "Your helpers take the day off. Every log and ore is yours to fetch.",
         "rule": "noHelpers", "goal": "gold", "base": 300000, "growth": 12, "minutes": 30,
         "trophy": {"type": "clickPower", "add": 1, "label": "+1 per tap, every gathering skill"}},
        {"id": "still_hands", "name": "Still Hands", "desc": "No tapping at all. The camp has to run on its own.",
         "rule": "noClicks", "goal": "gold", "base": 300000, "growth": 12, "minutes": 60,
         "trophy": {"type": "autoRateMult", "add": 0.03, "label": "+3% helper speed"}},
        {"id": "lean_season", "name": "Lean Season", "desc": "Every haul comes up half empty.",
         "rule": "halfYield", "goal": "levels", "base": 80, "growth": 1.2, "tiers": 14, "minutes": 60,
         "trophy": {"type": "xpMult", "add": 0.03, "label": "+3% XP"}},
        {"id": "full_larder", "name": "Full Larder", "desc": "The traders stay home, so nothing sells itself.",
         "rule": "noAutoSell", "goal": "crafts", "base": 4000, "growth": 5, "minutes": 30,
         "trophy": {"type": "qualityMult", "add": 0.03, "label": "+3% crafting quality"}},
        {"id": "iron_stomach", "name": "Iron Stomach", "desc": "No food in the field. Fight on your own regen.",
         "rule": "noFood", "goal": "kills", "base": 150, "growth": 1.75, "tiers": 5, "minutes": 60,
         "trophy": {"type": "attackMult", "add": 0.04, "label": "+4% attack"}},
        {"id": "tight_purse", "name": "Tight Purse", "desc": "No upgrades and no building until it's over.",
         "rule": "noShop", "goal": "gold", "base": 2000000, "growth": 15, "minutes": 120,
         "trophy": {"type": "sellMult", "add": 0.03, "label": "+3% sell prices"}},
    ],
}
dump("trials.json", trials)

# ---------- achievements ----------
A = []
def add(id_, name, desc, stat, value):
    A.append({"id": id_, "name": name, "desc": desc, "stat": stat, "value": value})

gold = [(1, "First Coin", "Earn your first gold"), (100, "Pocket Money", "100 gold earned"), (1e4, "Strongbox", "10K gold earned"),
        (1e6, "Counting House", "1M gold earned"), (1e8, "Merchant Prince", "100M gold earned"), (1e10, "Golden Canopy", "10B gold earned"),
        (1e12, "Trade Winds", "1T gold earned"), (1e15, "River of Coin", "1Qa gold earned"), (1e18, "Gilded Valley", "1Qi gold earned"),
        (1e21, "Mint of the Wilds", "1e21 gold earned"), (1e24, "Hoard Beyond Counting", "1e24 gold earned"),
        (1e30, "Sun-Bright Vault", "1e30 gold earned"), (1e36, "The Last Ledger", "1e36 gold earned")]
for i, (v, n, d) in enumerate(gold):
    add(f"gold_{i+1}", n, d + " (all time)", "lifetimeGold", v)

for i, (v, n) in enumerate([(15, "Finding Your Feet"), (30, "Handy"), (60, "Jack of Trades"), (120, "Seasoned"), (200, "Master Hands"),
                            (300, "Old Growth"), (400, "Wildwise"), (500, "Living Legend"), (990, "Every Skill, Every Level")]):
    add(f"levels_{i+1}", n, f"Total level {v} in one camp", "totalLevel", v)

for i, (v, n) in enumerate([(1, "Ninety-Nine"), (3, "Triple Crown"), (6, "Six of the Best")]):
    add(f"maxed_{i+1}", n, f"{v} skill{'s' if v > 1 else ''} at level 99 at once", "maxedSkills", v)

for i, (v, n) in enumerate([(100, "Tap Tap"), (1000, "Busy Fingers"), (10000, "Calloused"), (100000, "Woodpecker")]):
    add(f"clicks_{i+1}", n, f"Tap {v:,} times", "clicks", v)

for i, (v, n) in enumerate([(50, "Apprentice"), (1000, "Journeyman"), (50000, "Workshop Hum"), (1000000, "Assembly of Hands")]):
    add(f"crafts_{i+1}", n, f"Craft {v:,} items (all time)", "crafts", v)

for i, (v, n) in enumerate([(10, "Blooded"), (500, "Thicket Warden"), (10000, "Wildbreaker"), (250000, "Legend of the Pass")]):
    add(f"kills_{i+1}", n, f"Win {v:,} fights (all time)", "kills", v)

add("skills_1", "Breaking Ground", "Build your first skill building", "skillsUnlocked", 3)
add("skills_2", "Whole Camp", "Unlock all ten skills", "skillsUnlocked", 10)

for i, (v, n) in enumerate([(1, "Second Spark"), (5, "Keeper of Flames"), (20, "Phoenix Habit"), (50, "Ever-Burning"), (100, "Hundred Fires")]):
    add(f"rekindles_{i+1}", n, f"Rekindle {v} time{'s' if v > 1 else ''}", "rekindles", v)

for i, (v, n) in enumerate([(10, "Glowing"), (1000, "Ember Heap"), (1e6, "Ember Drifts"), (1e9, "Starfire"), (1e12, "Sun in a Jar")]):
    add(f"embers_{i+1}", n, f"Earn {v:,.0f} embers in total", "embersEarned", v)

for i, (v, n) in enumerate([(1, "New Glade"), (3, "Wanderer"), (10, "Many Hearths"), (30, "Forest Without End")]):
    add(f"replants_{i+1}", n, f"Replant {v} time{'s' if v > 1 else ''}", "replants", v)

for i, (v, n) in enumerate([(10, "Seed Pouch"), (100, "Seed Sack"), (1000, "Orchard in a Pocket"), (1e5, "The Wild Remembers")]):
    add(f"seeds_{i+1}", n, f"Earn {v:,.0f} heartseeds in total", "seedsEarned", v)

for i, (v, n) in enumerate([(10, "Curious"), (100, "Scholar"), (500, "Loremaster"), (1000, "Deep Roots")]):
    add(f"research_{i+1}", n, f"Own {v} research levels", "researchLevels", v)

for i, (v, n) in enumerate([(1, "Strange Find"), (25, "Collector"), (200, "Curator"), (1000, "Museum of the Wild")]):
    add(f"relics_{i+1}", n, f"Find {v} relic{'s' if v > 1 else ''}", "relicsFound", v)

for v, n in [(2, "Blue Glint"), (3, "Violet Hum"), (4, "Golden Whisper")]:
    add(f"rarity_{v}", n, f"Own {['', '', 'a rare', 'an epic', 'a legendary'][v]} relic", "bestRarity", v)
add("relic_max", "Polished to a Shine", "Upgrade a relic to level 10", "relicMaxLevel", 10)

for i, (v, n) in enumerate([(1, "Up for It"), (10, "Trial Hardened"), (50, "Glutton for Trouble"), (100, "Nothing Left to Prove")]):
    add(f"trials_{i+1}", n, f"Complete {v} trial{'s' if v > 1 else ''}", "trialsWon", v)

for i, (v, n) in enumerate([(7, "Into the Deepwild"), (11, "Deep Footing"), (21, "Lost to the Map"), (41, "Where Maps End")]):
    add(f"depth_{i+1}", n, f"Open {'Deepwild ' + str(v - 6) if v > 6 else 'zone ' + str(v)}", "bestZone", v)

for i, (v, n) in enumerate([(1 / 24, "First Hour"), (1, "Overnight"), (7, "A Week by the Fire"), (30, "Moon Turn"),
                            (90, "Season Keeper"), (180, "Half a Year"), (365, "A Year of Embers")]):
    add(f"age_{i+1}", n, ("Keep your camp for an hour" if v < 1 else f"Keep your camp for {int(v)} day{'s' if v > 1 else ''}"), "campDays", v)

for i, (v, n) in enumerate([(8, "Night Shift"), (100, "Absent Landlord"), (1000, "The Camp Runs Itself")]):
    add(f"offline_{i+1}", n, f"{v} hours of offline progress in total", "offlineHours", v)

for i, (v, n) in enumerate([(1, "Settling In"), (24, "Regular"), (250, "Fixture of the Forest")]):
    add(f"play_{i+1}", n, f"Play for {v} hour{'s' if v > 1 else ''} with the game open", "playHours", v)

add("creative_accounting", "Creative Accounting", "The ledger looks... generous.", "hidden", 0)

dump("achievements.json", {"bonusPer": 0.01, "achievements": A})
print(len(A), "achievements")

# ---------- calendar ----------
cal = {
    "boons": [
        {"id": "sharp_axes", "name": "Sharp Axes", "desc": "+50% Forestry yield and XP", "effects": [{"type": "yieldMult", "skill": "forestry", "add": 0.5}, {"type": "xpMult", "skill": "forestry", "add": 0.5}]},
        {"id": "rich_seams", "name": "Rich Seams", "desc": "+50% Mining yield and XP", "effects": [{"type": "yieldMult", "skill": "mining", "add": 0.5}, {"type": "xpMult", "skill": "mining", "add": 0.5}]},
        {"id": "fair_winds", "name": "Fair Winds", "desc": "+50% Fishing yield and XP", "effects": [{"type": "yieldMult", "skill": "fishing", "add": 0.5}, {"type": "xpMult", "skill": "fishing", "add": 0.5}]},
        {"id": "busy_hands", "name": "Busy Hands", "desc": "+20% helper speed", "effects": [{"type": "autoRateMult", "add": 0.2}]},
        {"id": "market_day", "name": "Market Day", "desc": "+15% sell prices", "effects": [{"type": "sellMult", "add": 0.15}]},
        {"id": "hunters_moon", "name": "Hunter's Moon", "desc": "+30% rare drops and relic find", "effects": [{"type": "dropMult", "add": 0.3}, {"type": "relicFind", "add": 0.3}]},
        {"id": "quick_study", "name": "Quick Study", "desc": "+20% XP", "effects": [{"type": "xpMult", "add": 0.2}]},
    ],
    "seasons": [
        {"id": "long_night", "name": "Long Night", "desc": "Helpers +20% speed, but prices drop 10%",
         "effects": [{"type": "autoRateMult", "add": 0.2}, {"type": "sellMult", "add": -0.1}]},
        {"id": "thaw", "name": "The Thaw", "desc": "Gathering yields +25%, crafting quality -15%",
         "effects": [{"type": "yieldMult", "add": 0.25}, {"type": "qualityMult", "add": -0.15}]},
        {"id": "forge_week", "name": "Forge Week", "desc": "Crafting quality +25%, gathering yields -10%",
         "effects": [{"type": "qualityMult", "add": 0.25}, {"type": "yieldMult", "add": -0.1}]},
        {"id": "war_drums", "name": "War Drums", "desc": "Attack +30% and drops +20%, but prices drop 10%",
         "effects": [{"type": "attackMult", "add": 0.3}, {"type": "dropMult", "add": 0.2}, {"type": "sellMult", "add": -0.1}]},
        {"id": "still_waters", "name": "Still Waters", "desc": "XP +20%, but prices drop 10%",
         "effects": [{"type": "xpMult", "add": 0.2}, {"type": "sellMult", "add": -0.1}]},
        {"id": "bountiful", "name": "Bountiful", "desc": "Prices +20%, XP -10%",
         "effects": [{"type": "sellMult", "add": 0.2}, {"type": "xpMult", "add": -0.1}]},
    ],
}
dump("calendar.json", cal)

# ---------- deepwild resource tiers ----------
deep = {
    "prefixes": ["Gloam", "Thornheart", "Rimebound", "Duskvein", "Umber", "Mirebright", "Ashen", "Wyrd", "Sablewood", "Lumen",
                 "Hollowsong", "Cinderglass", "Moonroot", "Stormgrain", "Voidbark", "Elder"],
    "levelStart": 86,
    "levelStep": 4,
    "valueGrowth": 2.0,
    "xpGrowth": 1.15,
    "maxTier": 1000,
    "gather": {
        "forestry": {"noun": "Log", "category": "logs", "fuel": 1},
        "mining": {"noun": "Ore", "category": "ore", "byproduct": {"item": "coal", "qty": 1}},
        "fishing": {"noun": "Eel", "category": "fish", "heal": 300, "healGrowth": 1.35},
    },
    "craft": {
        "joinery": {"noun": "Plank", "category": "planks", "from": "forestry", "inputQty": 2, "valueMult": 3},
        "smithing": {"noun": "Bar", "category": "bars", "from": "mining", "inputQty": 2, "fuel": 5, "fuelStep": 0, "valueMult": 2.8},
    },
}
dump("deep.json", deep)
