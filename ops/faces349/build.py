from pathlib import Path
import json
out=Path(__file__).parent
def fragment(name,a,b):
 s=Path('js/'+name+'.js').read_text()
 i=s.index(a)
 return s[i:s.index(b,i)]
a='  const village = {'
b='      const s = st.village, d = b.dataset;'
c='body = `<p class="hint">${_t("Титулы и рамки'
d="      const heroKey = 'map/hero-' + myKind();"
e='      } else {\n      const avatar = Figures.ownAvatar'
changes=[
 [a,fragment('screens','  function portraitChoice()',a)+a],
 [b,fragment('screens',b,'      if (d.tab) { s.tab').rstrip()],
 [c,c.replace('`<p','`${portraitChoice()}<p')],
 [d,e,fragment('mapview',d,e)],
 ['  function ownAvatar(kind,gear){','})();',fragment('figures','  function hasGift(kind)', '})();\n' if Path('js/figures.js').read_text().endswith('\n') else '})();')]
]
(out/'changes.json').write_text(json.dumps(changes,ensure_ascii=False))
