"""Run from repository root after regenerating the three simulation archives."""
import csv, gzip, json, statistics as st, subprocess
from collections import defaultdict
from pathlib import Path

root = Path('docs/equilibrium')
def node(expr):
    return json.loads(subprocess.check_output(['node','-e',"""
const H=require('./js/hero'), G=require('./js/items'), V=require('./js/gear-value');
console.log(JSON.stringify("""+expr+'))']))

def rows(name, size):
    with gzip.open(root/(name+'.csv.gz'),'rt') as f:
        data=list(csv.reader(f))
    assert len(data)==size and len({tuple(r[:3]) for r in data})==size
    return data

def save(name,header,data):
    with (root/(name+'.csv')).open('w',newline='') as out:
        writer=csv.writer(out,lineterminator='\n')
        writer.writerow(header.split())
        writer.writerows(data)

hp,old,shop=node("""[Array.from({length:10},(_,i)=>H.baseHp(10*i+10)),V.weights,
[...new Set(['human','elf','lizard','dwarf'].flatMap(f=>G.itemsFor(f).filter(i=>i.rarity!=='epic').map(i=>i.id)))]]""")
def band(l):
    return '1-30' if l<=30 else '31-70' if l<=70 else '71-100'

samples=defaultdict(list)
for l,seed,k,step,winner,score in rows('stats',7200):
    level=int(l)
    if k=='baseline':
        base=(seed,float(score))
        continue
    assert base[0]==seed and float(step)>0
    scale=hp[level//10-1] if k in ('health','power','defense') else 100
    samples[band(level),int(seed)%100>=15,k].append((float(score)-base[1])*scale/float(step))

weights=[]
for group in ['1-30','31-70','71-100']:
    for k in [*old,'leech','leechPower']:
        prior=old.get(k,.115)
        def slope(test):
            return st.mean(samples[group,test,k])/st.mean(samples[group,test,'health'])
        candidate=.75*prior+.25*max(0,min(2*prior,slope(False)))
        weights.append([group,k,prior,round(slope(False),3),round(candidate,3),round(slope(True),3)])
save('weights','levels stat current training candidate validation',weights)

def margin(a):
    return round(1.96*st.stdev(a)/len(a)**.5,3)
perks=[]
mix=[]
for name,size in [('pairs',1400),('stress',640)]:
    trials=defaultdict(dict)
    for l,seed,k,c,w,d in rows(name,size):
        trials[int(l),k][seed]=(int(w=='left'),float(d),int(c))
    for (l,k),t in trials.items():
        if k.endswith('-off'):
            continue
        if k not in ('morningstar','crossbow-heavy'):
            mix.append([l,k,next(iter(t.values()))[2],len(t),sum(v[0] for v in t.values()),round(st.mean(v[1] for v in t.values()),3)])
            continue
        control=trials[l,k+'-off']
        assert t.keys()==control.keys()
        diff=[v[1]-control[i][1] for i,v in t.items()]
        wins=[sum(v[0] for v in a.values()) for a in [control,t]]
        perks.append([name,l,k,len(t),*wins,round(st.mean(diff),4),margin(diff),
                      round(st.mean(diff)*hp[l//10-1]/st.mean(samples[band(l),False,'health']),2)])
save('perks','scenario level weapon pairs wins_off wins_on delta margin95 hp_equivalent',perks)
save('mix','level set points battles wins mean_hp_difference',mix)

prices=[]
with open('docs/measure-items.csv') as f:
    for r in csv.DictReader(f):
        price=int(r['base_price'])
        ratio=float(r['price_vs_slot_median'] or 0)
        gap=float(r['gap_percent'])
        reason='keep'
        if r['id'] not in shop: reason='outside_shop'
        elif 'perk' in r['review'] or r['type'] in ('compass','bag','leash','ranged'): reason='special'
        elif gap>30 and 0<ratio<2/3: reason='raise'
        elif gap< -30 and ratio>1.5: reason='lower'
        change={'raise':.05,'lower':-.05}.get(reason,0)
        proposed=price+int(price*change)
        assert abs(proposed-price)<=price*.05
        prices.append([r['id'],r['name'],r['tier'],r['type'],r['value'],r['target'],price,proposed,proposed-price,reason])
assert len(prices)==1650 and len(mix)==15 and len(perks)==14
save('prices','id name tier slot value target price proposal difference reason',prices)
