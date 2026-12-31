from pathlib import Path
import json
for file in ['game.js','campaign.js','index.html','api.cjs']:
 s=(Path('old')/file).read_text()
 if file=='game.js':
  for a,*rest in json.loads(Path('changes.json').read_text()):
   if s.count(a)!=1: raise SystemExit('Incompatible game.js at '+a[:30])
   i=s.index(a)
   j=i+len(a) if len(rest)==1 else s.index(rest[0],i)
   if j-i>1600: raise SystemExit('Unexpected block size')
   s=s[:i]+rest[-1]+s[j:]
 elif file=='api.cjs':
  if s.count('        if(winter){')!=1: raise SystemExit('Unexpected API')
  s=s.replace('        if(winter){',"        if(game==='hm'){")
 else:
  if s.count('.js?winter27')!=1: raise SystemExit('Unexpected '+file)
  s=s.replace('.js?winter27','.js?faces349')
 (Path('next')/file).write_text(s)
