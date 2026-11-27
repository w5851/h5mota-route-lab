"""Optimistic resource/experience relaxation for all suffixes of the measured 4F entry.
Every inequality is deliberately in the player's favor; not a winning route."""
from pathlib import Path
import argparse,hashlib,json,numpy as np
p=argparse.ArgumentParser(description=__doc__)
p.add_argument('root',nargs='?',type=Path,default=Path('target/pokemon-max'))
p.add_argument('--whole-game',action='store_true')
p.add_argument('--floor-resources',type=Path,help='optional complete WildArea opening graph from floor-resources')
p.add_argument('--out',type=Path,help='output JSON; defaults to a separate name for prefix bounds')
a=p.parse_args();root=a.root;whole=a.whole_game
t=json.loads((root/'tower.json').read_text(encoding='utf-8'));lv=t['levels'];en=t['foes']
d=np.fromfile(root/'damage.bin',dtype='<i2').reshape(31,35,6,10,10)
groups=None
if a.floor_resources:
    from prefix_bound import validate_report,adjust_prefixes
    groups=validate_report(a.floor_resources,t)
by_lvl=np.zeros(31,dtype=int)
base=1 if whole else 7
for l in range(base,30):by_lvl[l+1]=by_lvl[l]+int(lv[l]['need'])
# Use at most five RareCandies. Move them all to the end, giving every candy
# a full level, even if that means keeping partial XP instead of resetting it.
def level(xp,nrare):
    return min(30,int(np.searchsorted(by_lvl[base:],xp,side='right'))+base-1+nrare)
def configs():
    for q in range(2):
        for curse in range(2):
            for mask in range(8): # sand, band, scarf ever purchased
                equipment=[0,1,2]+[3+i for i in range(3) if mask>>i&1]
                skills=list(range(8))+([8] if curse else [])+([9] if q else [])
                yield 125*q+40*curse+sum([25,62,62][i] for i in range(3) if mask>>i&1),equipment,skills
m0=sum(x['money'] for x in en[:32]);e0=sum(x['exp'] for x in en[:32])
# For each wild enemy allow skip, egg, coin or combat gear. Ignore topology
# and use the most favorable possible damage at ANY level up to a proposed
# ceiling at the first side boss. Both side bosses may receive egg XP using any gear.
fixed_xp=85+1600;reserve=41;start_gold=54
if whole:
    # Start at full HP, ignore all damage and spending in the tutorial. The
    # coin and 2 small potions are awarded only after the sixth 3F battle.
    # The egg is absent on 1F and 2F. The first three floors have no shop,
    # no backwards stair and no XP candy. All four small potions are free.
    fixed_xp=1600+sum(f['maxXP'] for f in t['tutorial'])
    start_gold=sum(f['money'] for f in t['tutorial'])
    reserve=lv[1]['hpmax']+20*(2+sum(f['groundSmallPotions'] for f in t['tutorial']))
result=(-1,None);shape=0
for cost,eq,skills in configs():
    # Drop skill-slot count, ordering, equipment/skill acquisition timing,
    # floor topology, HP survival, and expenditure needed to refill early.
    mat=d[:,:,eq,:,:][:,:,:,skills,:][:,:,:,:,skills].min(axis=(2,3,4))
    assert mat[base:].min()>=0 # no player move in this tower grants net healing
    cum=np.minimum.accumulate(mat[base:],axis=0)
    # Vectorized knapsack: lambda below prices XP as well as money and damage.
    # For each first/last level pair and boss ordering the lower XP requirement
    # constrains how much revenue can really be made while meeting those levels.
    # Each independently maximized affine sum is an upper bound; take the min.
    lowerXp=lambda l:int(by_lvl[max(base,l-5)])
    max_entry=int(np.searchsorted(by_lvl[base:],fixed_xp-1600,side='right'))+base-1
    for l0 in range(base,level(fixed_xp+sum(f['exp']*3//2 for f in en[:32]),5)+1):
        raw=d[base:l0+1,:32,:,:,:][:,:,:,skills,:][:,:,:,:,skills].min(axis=(0,3,4)).astype(float)
        m=np.array([f['money'] for f in en[:32]])[:,None]
        xp=np.array([f['exp'] for f in en[:32]])[:,None]
        # Currency can fund at most 50/45 points per gold, even with mixed potions.
        reward=m*np.array([2 if e==0 else 1 for e in eq])*(50/45)
        xpgear=np.where(np.array(eq)==1,xp*3//2,xp)
        net=reward-raw[:,eq]
        lambdas=np.r_[np.arange(0,.205,.005),.22,.25,.3,.4,.5,1.]
        # Only one of the two opening cells must be fought at level 7. Give
        # it any gear in the portfolio (actual pre-shop gear is a subset).
        pay=net[None,:,:]+lambdas[:,None,None]*xpgear[None,:,:]
        contrib=np.maximum(pay.max(axis=2),0.)
        wild=contrib.sum(axis=1)
        # Enforce one real opening battle. Its element was already counted in
        # the independent sum; replace that element, then maximize over openings.
        fixes=[]
        for f in (0,2):
            # Use the real starting gear, even if the portfolio later sells it.
            rd=d[base:max_entry+1,f,:3,:4,:4].min(axis=(0,2,3)).astype(float)
            er=en[f]['exp'];mr=en[f]['money']*np.array([2,1,1])*(50/45)
            pf=(mr-rd)[None,:]+lambdas[:,None]*np.array([er,er*3//2,er])[None,:]
            fixes.append(pf.max(axis=1)-contrib[:,f])
        opening=np.maximum(*fixes)
        if groups:
            stronger=adjust_prefixes(groups,by_lvl,base,fixed_xp-1600,lv,d,en,eq,skills,lambdas,contrib,l0)
            opening=np.minimum(opening,stronger)  # both relaxations cover every opening
        wild+=opening
        for f1,f2 in [(33,34),(34,33)]:
            for l1 in range(l0,31):
                for l2 in range(l1,31):
                    # Reach these three actual levels. Gift every candy before
                    # each checkpoint, and the full 2700 XP from each side boss.
                    need=max(0,lowerXp(l0)-fixed_xp,lowerXp(l1)-fixed_xp-2700,lowerXp(l2)-fixed_xp-5400)
                    if need>sum(f['exp']*3//2 for f in en[:32]):continue
                    dm=[int(cum[l-base,f]) for l,f in zip([l0,l1,l2],[f1,f2,32])]
                    gain=lv[l2]['hpmax']-lv[base]['hpmax']
                    # Entry reserve 41, free ground potions 220, free water
                    # equip liquidation 25, starting money 54.
                    cash=(start_gold+25-cost)*(50/45)
                    relaxed=wild-lambdas*need
                    j=relaxed.argmin()
                    # A map MaxPotion can restore more than its 100-point
                    # scoring value at a high level. Bought MaxPotions cost
                    # 888, so their benefit is covered by the gold relaxation.
                    extra_full=max(0,lv[l2]['hpmax']-1-100)
                    bound=int(np.floor(reserve+220+extra_full+gain+cash+relaxed[j]-sum(dm)+1e-6))
                    shape+=1
                    if bound>result[0]:result=(bound,{'netAcquisitionCost':cost,'equipment':eq,'skills':skills,'bossLevels':[l0,l1,l2],'optimisticBossDamages':dm,'wildXPNeeded':need,'xpPrice':float(lambdas[j]),'levelHPGain':gain,'possibleExtraFullRestore':extra_full})
record={'scope':'suffix from verified 4F entry (21 HP, one 20 potion, 54 gold, 85 XP at level 7)','upperBound':int(result[0]),'maximizerOfRelaxation':result[1],'relaxationCases':shape,'allWildBaseMoney':m0,'allWildBaseXP':e0,'rareCandies':5,'ordinaryXPCandyXP':1600,'groundPotionScore':220}
if whole: record.update(scope='whole game, normal mechanics; all three tutorial floors granted without damage or spending',tutorial=t['tutorial'],maxTutorialXP=fixed_xp-1600,maxTutorialMoney=start_gold,maxTutorialSmallPotions=(reserve-lv[1]['hpmax'])//20)
if groups:
    record['requiredOpeningBattles']=len(groups)
    record['inputSHA256']={k:hashlib.sha256(v.read_bytes()).hexdigest() for k,v in
        [('floorResources',a.floor_resources),('tower',root/'tower.json'),('damage',root/'damage.bin')]}
filename=('upper-whole' if whole else 'upper')+('-prefix' if groups else '')+'.json'
output=a.out or root/filename
output.parent.mkdir(parents=True,exist_ok=True)
output.write_text(json.dumps(record,ensure_ascii=False,indent=2),encoding='utf-8');print(record)
