# Generates src/data/research.json: 8 branches x (root + 3 lanes of 10 + capstone) = 256 nodes.
# Usage: python tools/gen_research.py [out_file]
import json, os, sys

OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), "..", "src", "data", "research.json")

TIERS = ["Novice", "Steady", "Practiced", "Seasoned", "Skilled", "Expert", "Masterful", "Grand", "Elder", "Mythic"]

def E(type, add, skill=None, target=None):
    e = {"type": type, "add": add}
    if skill: e["skill"] = skill
    if target: e["target"] = target
    return e

def gather(skill, third):
    return [
        ("Swing" if skill == "forestry" else "Strike" if skill == "mining" else "Cast", [E("yieldMult", 0.10, skill)]),
        ("Crew" if skill == "forestry" else "Shift" if skill == "mining" else "Nets", [E("autoRateMult", 0.06, skill)]),
        third,
    ]

def craft(skill, a, b, c):
    return [(a, [E("autoRateMult", 0.06, skill)]), (b, [E("qualityMult", 0.04, skill)]), (c, [E("xpMult", 0.05, skill)])]

BRANCHES = [
    dict(id="grove", name="Grove", color="#6fbf4a", desc="Forestry: bigger hauls, busier crews.",
         root=("Sapling Lore", [E("clickPower", 1, "forestry")], 5),
         lanes=gather("forestry", ("Woodlore", [E("xpMult", 0.05, "forestry")])),
         cap=("Heartwood Pact", [E("helperSlots", 1, "forestry")], 2)),
    dict(id="seam", name="Deep Seam", color="#a8a29a", desc="Mining: richer veins, more coal.",
         root=("Seam Sense", [E("clickPower", 1, "mining")], 5),
         lanes=gather("mining", ("Stonelore", [E("xpMult", 0.05, "mining")])),
         cap=("Deep Pact", [E("helperSlots", 1, "mining")], 2)),
    dict(id="water", name="Still Water", color="#4fa3d9", desc="Fishing: more fish, better meals.",
         root=("Quiet Bank", [E("clickPower", 1, "fishing")], 5),
         lanes=gather("fishing", ("Brine Cure", [E("healMult", 0.05)])),
         cap=("Tide Pact", [E("helperSlots", 1, "fishing")], 2)),
    dict(id="bench", name="Bench Lore", color="#d9a066", desc="Joinery: faster hands, finer goods.",
         root=("Square and Level", [E("clickPower", 1, "joinery")], 5),
         lanes=craft("joinery", "Hands", "Finish", "Benchlore"),
         cap=("Guild Seal", [E("helperSlots", 1, "joinery")], 2)),
    dict(id="anvil", name="Anvil Lore", color="#e0703a", desc="Smithing: hotter fires, better steel.",
         root=("First Spark", [E("clickPower", 1, "smithing")], 5),
         lanes=craft("smithing", "Bellows", "Temper", "Forgelore"),
         cap=("Anvil Oath", [E("helperSlots", 1, "smithing")], 2)),
    dict(id="drums", name="War Drums", color="#d9534f", desc="Combat: hit harder, last longer, find more.",
         root=("Drumbeat", [E("attackMult", 0.05)], 5),
         lanes=[("Edge", [E("attackMult", 0.05)]), ("Grit", [E("maxHpAdd", 15)]), ("Plunder", [E("dropMult", 0.04)])],
         cap=("Iron Skin", [E("defenseAdd", 10)], 3)),
    dict(id="hearth", name="Hearth", color="#f2b84b", desc="Embers burn brighter; the camp keeps working longer and starts stronger.",
         root=("Banked Coals", [E("emberPower", 0.05)], 5),
         lanes=[("Warmth", [E("emberPower", 0.03)]), ("Long Night", [E("offlineCapHours", 0.25)]), ("Head Start", None)],
         cap=("Undying Flame", [E("globalMult", 0.25)], 3)),
    dict(id="market", name="Market", color="#c9a0dc", desc="Better prices, more embers, quicker learning.",
         root=("Open Stall", [E("sellMult", 0.05)], 5),
         lanes=[("Haggle", [E("sellMult", 0.05)]), ("Bright Sparks", [E("emberGain", 0.03)]), ("Patronage", [E("xpMult", 0.03)])],
         cap=("Merchant Crown", [E("globalMult", 0.25)], 3)),
]

# Head Start lane: free buildings at some depths, starting gold at the rest
HEAD_START_BUILDINGS = {2: ("quarry", "Quarry Path"), 3: ("dock", "Fishing Dock"), 5: ("forge", "Forge"), 7: ("training_yard", "Training Yard")}

# x5 per depth: the first steps stay cheap, the deep end outlasts a week of rekindling
def cost(depth):
    return max(1, round(3 * 5 ** (depth - 1)))

def max_level(depth):
    return 10 if depth <= 3 else 8 if depth <= 6 else 6 if depth <= 9 else 5

def growth(depth):
    return round(1.5 + 0.02 * depth, 2)

nodes = []
for b in BRANCHES:
    rid = f"{b['id']}_root"
    rname, reff, rmax = b["root"]
    nodes.append(dict(id=rid, branch=b["id"], lane=0, depth=0, name=rname, maxLevel=rmax, cost=1, costGrowth=1.6, effects=reff, requires=[]))
    ends = []
    for li, (noun, eff) in enumerate(b["lanes"], start=1):
        prev = rid
        for d in range(1, 11):
            nid = f"{b['id']}_{li}_{d}"
            n = dict(id=nid, branch=b["id"], lane=li, depth=d, name=f"{TIERS[d-1]} {noun}", maxLevel=max_level(d),
                     cost=cost(d), costGrowth=growth(d), effects=eff, requires=[prev])
            if eff is None:  # Head Start
                if d in HEAD_START_BUILDINGS:
                    bid, bname = HEAD_START_BUILDINGS[d]
                    n.update(name=f"Prebuilt {bname}", maxLevel=1, effects=[E("startBuilding", 1, target=bid)])
                else:
                    n["effects"] = [E("startGold", int(100 * 6 ** d))]
            nodes.append(n)
            prev = nid
        ends.append(prev)
    cname, ceff, cmax = b["cap"]
    nodes.append(dict(id=f"{b['id']}_cap", branch=b["id"], lane=4, depth=11, name=cname, maxLevel=cmax, cost=cost(11), costGrowth=4,
                      effects=ceff, requires=ends))

out = {"branches": [{k: b[k] for k in ("id", "name", "color", "desc")} for b in BRANCHES], "nodes": nodes}
with open(OUT, "w", encoding="utf-8") as f:
    f.write('{\n  "branches": [\n')
    f.write(",\n".join("    " + json.dumps(b) for b in out["branches"]))
    f.write('\n  ],\n  "nodes": [\n')
    f.write(",\n".join("    " + json.dumps(n) for n in nodes))
    f.write("\n  ]\n}\n")
print(len(nodes), "nodes")
