# One-off from phase 2: patched the phase 1 data in place to add Mining, Fishing,
# Smithing, Combat, zones and buildings. Kept for history only. The data has been
# hand-tuned since, so running it again would undo that and duplicate items.
import json, math, sys, os
if "--i-know" not in sys.argv:
    sys.exit("archive/gen_phase2.py is history, not a generator. See the note at the top.")
D = sys.argv[1]
def load(n): return json.load(open(os.path.join(D, n), encoding='utf-8'))
def save_list(n, rows):
    open(os.path.join(D, n), 'w', encoding='utf-8').write("[\n" + ",\n".join("  " + json.dumps(r) for r in rows) + "\n]\n")

items = load('items.json')
for it in items:
    if it['id'].endswith('_log'): it['category'] = 'logs'
    elif it['id'].endswith('_plank'): it['category'] = 'planks'
    else: it['category'] = 'goods'

TIERS = ['copper','iron','silver','cobalt','glimmer','emberite','starmetal','aether']
TNAME = ['Copper','Iron','Silver','Cobalt','Glimmer','Emberite','Starmetal','Aether']
TCOL = ['#c8794a','#8d949c','#d6dbe0','#3f6fd8','#6fe0c8','#ff6a3a','#b8a6ff','#f3e2ff']
LV = [1,10,20,30,42,55,68,82]
ORE_V = [1.5,5,14,40,120,360,1100,3300]
ORE_XP = [5,8,11,15,20,25,31,39]
PLANKS = ['pine_plank','birch_plank','oak_plank','maple_plank','ironbark_plank','emberwood_plank','starwood_plank','heartwood_plank']
FUEL = [('pine_log',1),('coal',1),('coal',1),('coal',2),('coal',2),('coal',3),('coal',3),('coal',4)]
RARE = [('briar_pelt','Briar Pelt',25,'#8a6a4a'),('barrow_bone','Barrow Bone',120,'#e8e0c8'),('ember_core','Ember Core',500,'#ff7a2a'),
        ('frost_shard','Frost Shard',2000,'#a8e6ff'),('star_dust','Star Dust',8000,'#fff3a0'),('hollow_heart','Hollow Heart',30000,'#b04aff'),
        ('wild_essence','Wild Essence',100000,'#5dffb0')]
SWORD_ATK = [4,10,22,45,90,170,320,600]
MAIL_DEF = [3,8,18,38,75,140,260,480]
MAIL_HP = [10,25,50,90,150,240,380,600]
val = {i['id']: i['value'] for i in items}

new = []
def add(**k): new.append(k); val[k['id']] = k['value']
for t,(tid,tn,col) in enumerate(zip(TIERS,TNAME,TCOL)):
    add(id=f'{tid}_ore', name=f'{tn} Ore', kind='resource', category='ore', value=ORE_V[t], color=col)
    if t == 1: add(id='coal', name='Coal', kind='resource', category='ore', value=4, color='#3a3a40')
FISH = [('sunfish','Sunfish',1,5,2,6,'#f2c14e'),('trout','River Trout',8,7,5,12,'#9bb87a'),('salmon','Salmon',16,9,12,22,'#f08a6a'),
        ('pike','Pike',25,12,28,36,'#6f8f5a'),('mud_eel','Mud Eel',34,15,60,55,'#6a5a48'),('silverfin','Silverfin',44,20,140,85,'#cfd8e0'),
        ('glowfin','Glowfin',56,25,330,130,'#7fffd0'),('stormray','Stormray',68,31,800,200,'#5a6fd8'),('deepmaw','Deepmaw',82,39,2000,300,'#2a3a6a')]
for fid,fn,lvl,xp,v,heal,col in FISH:
    add(id=fid, name=fn, kind='resource', category='fish', value=v, color=col, heal=heal)
for rid,rn,v,col in RARE:
    add(id=rid, name=rn, kind='rare', category='rare', value=v, color=col)

recipes = load('recipes.json')
smith = []
for t,(tid,tn,col) in enumerate(zip(TIERS,TNAME,TCOL)):
    fuel, fq = FUEL[t]
    bar_v = round((2*val[f'{tid}_ore'] + fq*val[fuel]) * 1.4, 1)
    add(id=f'{tid}_bar', name=f'{tn} Bar', kind='product', category='bars', value=bar_v, color=col)
    bxp = [8,12,17,23,30,38,47,58][t]
    smith.append(dict(id=f'{tid}_bar', skill='smithing', level=LV[t], inputs={f'{tid}_ore':2, fuel:fq}, output=dict(item=f'{tid}_bar', qty=1), xp=bxp))
    plank = PLANKS[t]
    tool_v = round((2*bar_v + val[plank]) * 1.5)
    k = t + 1
    for kind, nm, skill, inputs in [('hatchet','Hatchet','forestry',{f'{tid}_bar':2, plank:1}),
                                    ('pickaxe','Pickaxe','mining',{f'{tid}_bar':2, plank:1}),
                                    ('rod','Rod','fishing',{f'{tid}_bar':1, plank:2})]:
        iid = f'{tid}_{kind}'
        add(id=iid, name=f'{tn} {nm}', kind='product', category='tools', value=tool_v, color=col,
            toolFor=skill, toolEffects=[dict(type='yieldMult', skill=skill, add=round(0.2*k,2)), dict(type='autoRateMult', skill=skill, add=round(0.1*k,2))])
        smith.append(dict(id=iid, skill='smithing', level=LV[t]+2, inputs=inputs, output=dict(item=iid, qty=1), xp=round(bxp*2.5)))
    s_in = {f'{tid}_bar':3, plank:1}
    if t >= 3: s_in[RARE[t-3][0]] = 1
    sv = round((3*bar_v + val[plank] + (RARE[t-3][2] if t>=3 else 0)) * 1.6)
    add(id=f'{tid}_sword', name=f'{tn} Sword', kind='product', category='gear', value=sv, color=col, equip=dict(slot='weapon', attack=SWORD_ATK[t]))
    smith.append(dict(id=f'{tid}_sword', skill='smithing', level=LV[t]+4, inputs=s_in, output=dict(item=f'{tid}_sword', qty=1), xp=round(bxp*3.5)))
    m_in = {f'{tid}_bar':5}
    if t >= 2: m_in[RARE[t-2][0]] = 2
    mv = round((5*bar_v + (2*RARE[t-2][2] if t>=2 else 0)) * 1.6)
    add(id=f'{tid}_mail', name=f'{tn} Mail', kind='product', category='gear', value=mv, color=col, equip=dict(slot='armor', defense=MAIL_DEF[t], hp=MAIL_HP[t]))
    smith.append(dict(id=f'{tid}_mail', skill='smithing', level=LV[t]+6, inputs=m_in, output=dict(item=f'{tid}_mail', qty=1), xp=round(bxp*5)))

items = items + new
save_list('items.json', items)
recipes = [r for r in recipes if r['skill'] != 'smithing'] + smith
save_list('recipes.json', recipes)

# ---------- skills ----------
skills = load('skills.json')
skills[0]['station'] = dict(kind='tree', x=300, y=260)
skills[1]['station'] = dict(kind='bench', x=900, y=260)
for s in skills: s.pop('requires', None)

def gather_unlocks(sid, worker, extra):
    u = []
    for lv in [1,8,18,30,45,60,75,90]:
        u.append(dict(level=lv, text=("Room for 1 " + worker.lower()) if lv == 1 else f"Bigger camp: room for 1 more {worker.lower()}", effects=[dict(type='helperSlots', skill=sid, add=1)]))
    u += [dict(level=3, text=f"+10% yield", effects=[dict(type='yieldMult', skill=sid, add=0.1)]),
          dict(level=12, text="+1 per click", effects=[dict(type='clickPower', skill=sid, add=1)]),
          dict(level=15, text=f"{worker}s work 15% faster", effects=[dict(type='autoRateMult', skill=sid, add=0.15)]),
          dict(level=25, text="+25% yield", effects=[dict(type='yieldMult', skill=sid, add=0.25)]),
          dict(level=35, text=f"{worker}s work 25% faster", effects=[dict(type='autoRateMult', skill=sid, add=0.25)]),
          dict(level=48, text="+3 per click", effects=[dict(type='clickPower', skill=sid, add=3)]),
          dict(level=63, text="+50% yield", effects=[dict(type='yieldMult', skill=sid, add=0.5)]),
          dict(level=78, text="+20% XP in this skill", effects=[dict(type='xpMult', skill=sid, add=0.2)]),
          dict(level=92, text=f"{worker}s work 50% faster", effects=[dict(type='autoRateMult', skill=sid, add=0.5)]),
          dict(level=99, text="Mastery: double yield", effects=[dict(type='yieldMult', skill=sid, add=1)])]
    u += extra
    return sorted(u, key=lambda x: x['level'])

ores = [dict(id=t, name=n, level=l, item=f'{t}_ore', xp=x, color=c) for t,n,l,x,c in zip(TIERS,TNAME,LV,ORE_XP,TCOL)]
ores.insert(2, dict(id='coal', name='Coal', level=15, item='coal', xp=9, color='#3a3a40'))
mining = dict(id='mining', name='Mining', kind='gathering', verb='Mine', color='#9aa3b5', workerName='Miner',
              requires=dict(building='quarry'), station=dict(kind='rock', x=300, y=640), nodes=ores,
              unlocks=gather_unlocks('mining','Miner',[]), synergy=[])
fishing = dict(id='fishing', name='Fishing', kind='gathering', verb='Fish', color='#4fa8d8', workerName='Angler',
               requires=dict(building='dock'), station=dict(kind='pond', x=600, y=860),
               nodes=[dict(id=f, name=n, level=l, item=f, xp=x, color=c) for f,n,l,x,v,h,c in FISH],
               unlocks=gather_unlocks('fishing','Angler',[dict(level=40, text="Smoked catch: food heals 20% more", effects=[dict(type='healMult', add=0.2)])]),
               synergy=[])
def prod_unlocks(sid, worker):
    u = []
    for lv in [1,9,20,32,47,61,76,91]:
        u.append(dict(level=lv, text=("Room for 1 " + worker.lower()) if lv == 1 else f"Bigger workshop: room for 1 more {worker.lower()}", effects=[dict(type='helperSlots', skill=sid, add=1)]))
    u += [dict(level=5, text="+1 craft per click", effects=[dict(type='clickPower', skill=sid, add=1)]),
          dict(level=14, text="Goods sell for 10% more", effects=[dict(type='qualityMult', skill=sid, add=0.1)]),
          dict(level=24, text=f"{worker}s work 20% faster", effects=[dict(type='autoRateMult', skill=sid, add=0.2)]),
          dict(level=38, text="Goods sell for 20% more", effects=[dict(type='qualityMult', skill=sid, add=0.2)]),
          dict(level=45, text="+2 crafts per click", effects=[dict(type='clickPower', skill=sid, add=2)]),
          dict(level=56, text=f"{worker}s work 35% faster", effects=[dict(type='autoRateMult', skill=sid, add=0.35)]),
          dict(level=70, text="Goods sell for 40% more", effects=[dict(type='qualityMult', skill=sid, add=0.4)]),
          dict(level=85, text="+20% XP in this skill", effects=[dict(type='xpMult', skill=sid, add=0.2)]),
          dict(level=99, text="Mastery: goods sell for double", effects=[dict(type='qualityMult', skill=sid, add=1)])]
    return sorted(u, key=lambda x: x['level'])
smithing = dict(id='smithing', name='Smithing', kind='production', verb='Forge', color='#e07a3a', workerName='Forge hand',
                requires=dict(building='forge'), station=dict(kind='forge', x=900, y=640),
                unlocks=prod_unlocks('smithing','Forge hand'), synergy=[dict(skill='smithing', perLevel=0.01), dict(skill='mining', perLevel=0.004)])
combat = dict(id='combat', name='Combat', kind='combat', verb='Strike', color='#d8485a', workerName='Guard',
              requires=dict(building='training_yard'), station=dict(kind='arena', x=600, y=-20),
              unlocks=[dict(level=5, text="+10% attack", effects=[dict(type='attackMult', add=0.1)]),
                       dict(level=10, text="+20 max HP", effects=[dict(type='maxHpAdd', add=20)]),
                       dict(level=15, text="Catch your breath: regenerate 50% faster", effects=[dict(type='regenMult', add=0.5)]),
                       dict(level=20, text="Keen eye: +10% rare drops", effects=[dict(type='dropMult', add=0.1)]),
                       dict(level=28, text="+15% attack", effects=[dict(type='attackMult', add=0.15)]),
                       dict(level=36, text="+5 defense", effects=[dict(type='defenseAdd', add=5)]),
                       dict(level=45, text="+50 max HP", effects=[dict(type='maxHpAdd', add=50)]),
                       dict(level=55, text="+20% attack", effects=[dict(type='attackMult', add=0.2)]),
                       dict(level=65, text="Scavenger: +15% rare drops", effects=[dict(type='dropMult', add=0.15)]),
                       dict(level=75, text="Battle-hardened: +10% XP in every skill", effects=[dict(type='xpMult', add=0.1)]),
                       dict(level=85, text="+30% attack", effects=[dict(type='attackMult', add=0.3)]),
                       dict(level=99, text="Mastery: double attack", effects=[dict(type='attackMult', add=1)])],
              synergy=[])
# keep original two first, then insert new ones in a sensible order
skills = [skills[0], mining, fishing, skills[1], smithing, combat]
json.dump(skills, open(os.path.join(D,'skills.json'),'w'), indent=2)

# ---------- zones ----------
def player(L, t):
    sw = SWORD_ATK[t] if t >= 0 else 0
    d = (MAIL_DEF[t] if t >= 0 else 0) + 0.3*L
    hp = 40 + 8*(L-1) + (MAIL_HP[t] if t >= 0 else 0)
    return 2 + 0.8*L + sw, d, hp
ZN = [('briar_thicket','Briar Thicket',1,-1,'#7a9a4a',['Thornback Hare','Bramble Boar','Briar Wolf']),
      ('mossy_barrows','Mossy Barrows',10,0,'#6a8a7a',['Barrow Rat','Moss Ghoul','Grave Hound']),
      ('cinder_flats','Cinder Flats',22,1,'#c8582a',['Ash Lizard','Cinder Imp','Coal Golem']),
      ('frostfang_pass','Frostfang Pass',35,2,'#8ac8e8',['Snow Lynx','Frost Wight','Icefang Bear']),
      ('starfall_crater','Starfall Crater',50,3,'#9a7aff',['Crater Crawler','Star-eaten Stag','Meteor Wyrm']),
      ('hollow_spire','Hollow Spire',68,4,'#7a3aa8',['Hollow Knight','Spire Wraith','Echo Drake'])]
XP = [6,30,90,220,480,900]; GOLD = [2,10,40,160,600,2200]; CH = [0.2,0.12,0.08,0.06,0.05,0.04]
zones = []
for i,(zid,zn,L,t,col,en) in enumerate(ZN):
    A,Dd,H = player(L,t)
    ehp = round(A*6)
    e = 0.06*H
    atk = round((e + math.sqrt(e*e + 4*e*Dd))/2, 1)
    zones.append(dict(id=zid, name=zn, level=L, color=col, hp=ehp, attack=atk, xp=XP[i], gold=GOLD[i],
                      enemies=en, drops=[dict(item=RARE[i][0], chance=CH[i])]))
A,Dd,H = player(80, 5)
e = 0.06*H
deep = dict(idPrefix='deepwild', name='Deepwild', level=80, levelStep=8, color='#2a8a6a',
            hp=round(A*6), attack=round((e + math.sqrt(e*e+4*e*Dd))/2,1), xp=1500, gold=8000,
            hpGrowth=1.7, attackGrowth=1.35, xpGrowth=1.5, goldGrowth=1.8,
            enemies=['Wildborn Stalker','Rootbound Titan','Feral Thornlord','Mossback Behemoth','Gloomhorn'],
            drops=[dict(item='wild_essence', chance=0.03)])
json.dump(dict(unlockKills=20, respawnSeconds=1.5, zones=zones, procedural=deep), open(os.path.join(D,'zones.json'),'w'), indent=2)

# ---------- upgrades ----------
ups = load('upgrades.json')
for u in ups:
    if u['id'] == 'woodcutter': u['desc'] = "+0.2 chops per second, even while you're away. Each needs a camp slot; Forestry levels open more."
ups += [
 dict(id='sturdy_pick', name='Sturdy Pick Grip', desc='+1 ore per click.', baseCost=60, costGrowth=1.55, requires=dict(skill='mining', level=1), effects=[dict(type='clickPower', skill='mining', add=1)]),
 dict(id='miner', name='Hire a Miner', desc='+0.2 swings per second at the rock. Mining levels open more slots.', baseCost=250, costGrowth=3.2, slotSkill='mining', requires=dict(skill='mining', level=1), effects=[dict(type='autoRate', skill='mining', add=0.2)]),
 dict(id='fine_bait', name='Fine Bait', desc='+1 fish per click.', baseCost=200, costGrowth=1.55, requires=dict(skill='fishing', level=1), effects=[dict(type='clickPower', skill='fishing', add=1)]),
 dict(id='angler', name='Hire an Angler', desc='+0.2 casts per second at the pond. Fishing levels open more slots.', baseCost=600, costGrowth=3.2, slotSkill='fishing', requires=dict(skill='fishing', level=1), effects=[dict(type='autoRate', skill='fishing', add=0.2)]),
 dict(id='forge_hand', name='Hire a Forge Hand', desc='+0.2 forgings per second on the selected recipe, while materials last.', baseCost=2000, costGrowth=3.2, slotSkill='smithing', requires=dict(skill='smithing', level=1), effects=[dict(type='autoRate', skill='smithing', add=0.2)]),
 dict(id='sparring', name='Sparring Lessons', desc='+10% attack in combat.', baseCost=3000, costGrowth=2.2, requires=dict(skill='combat', level=1), effects=[dict(type='attackMult', add=0.1)]),
]
json.dump(ups, open(os.path.join(D,'upgrades.json'),'w'), indent=2)

# ---------- buildings ----------
B = [
 dict(id='quarry', name='Quarry Path', desc='Clear a path to the rocks. Unlocks Mining.', gold=100, items={'pine_log':25}, unlocksSkill='mining'),
 dict(id='dock', name='Fishing Dock', desc='A little jetty on the pond. Unlocks Fishing.', gold=350, items={'pine_plank':12,'copper_ore':10}, unlocksSkill='fishing'),
 dict(id='forge', name='Forge', desc='Furnace and anvil. Unlocks Smithing: bars, tools and gear.', gold=1200, items={'copper_ore':40,'birch_plank':8}, unlocksSkill='smithing'),
 dict(id='training_yard', name='Training Yard', desc='A gate to the wilds. Unlocks Combat and its rare drops.', gold=3500, items={'copper_sword':1,'oak_plank':6}, unlocksSkill='combat'),
 dict(id='sawmill', name='Sawmill', desc='Apprentices work 15% faster per level.', gold=2500, items={'oak_plank':10}, goldGrowth=3, itemGrowth=1.8, maxLevel=10, effects=[dict(type='autoRateMult', skill='joinery', add=0.15)]),
 dict(id='smelter', name='Smelter', desc='Forge hands work 15% faster per level.', gold=4000, items={'iron_bar':5}, goldGrowth=3, itemGrowth=1.8, maxLevel=10, effects=[dict(type='autoRateMult', skill='smithing', add=0.15)]),
 dict(id='lumber_shed', name='Lumber Shed', desc='+10% logs, ore and fish per level.', gold=1800, items={'birch_plank':10, 'copper_bar':4}, goldGrowth=3, itemGrowth=1.8, maxLevel=10, effects=[dict(type='yieldMult', skill='forestry', add=0.1), dict(type='yieldMult', skill='mining', add=0.1), dict(type='yieldMult', skill='fishing', add=0.1)]),
 dict(id='smokehouse', name='Smokehouse', desc='Food heals 20% more per level.', gold=3000, items={'trout':20, 'birch_plank':5}, goldGrowth=3, itemGrowth=1.8, maxLevel=10, effects=[dict(type='healMult', add=0.2)]),
 dict(id='watchtower', name='Watchtower', desc='+10% attack and +5% rare drops per level.', gold=8000, items={'barrow_bone':3, 'iron_bar':10}, goldGrowth=3, itemGrowth=1.8, maxLevel=10, effects=[dict(type='attackMult', add=0.1), dict(type='dropMult', add=0.05)]),
]
for b in B:
    b.setdefault('goldGrowth', 1); b.setdefault('itemGrowth', 1); b.setdefault('maxLevel', 1); b.setdefault('effects', [])
json.dump(B, open(os.path.join(D,'buildings.json'),'w'), indent=2)
print(len(items), 'items', len(recipes), 'recipes', 'zones:', [(z['id'], z['hp'], z['attack']) for z in zones], 'deep', deep['hp'], deep['attack'])
