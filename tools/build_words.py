# Maakt public/data/words.json opnieuw aan.
# Gebruik: python tools/build_words.py <map> public/data/words.json
# In <map> staan:
#   enable1.txt     : ENABLE-woordenlijst (publiek domein)
#   freq.txt        : en_50k.txt uit https://github.com/hermitdave/FrequencyWords (CC BY-SA 4.0)
#   wiktionary5.txt : (optioneel) uitvoer van tools/extract_wiktionary.py
# Uitvoer: {"answers": oplossingen (makkelijk -> moeilijk), "guesses": alle toegestane gokwoorden}
# Let op: de volgorde van "answers" bepaalt de woordrating in de solo ladder.
import sys,math,json
d=sys.argv[1]
en=set(w.strip() for w in open(d+'/enable1.txt'))
five=sorted(w for w in en if len(w)==5 and w.isalpha() and w.isascii())
rank={}
for i,l in enumerate(open(d+'/freq.txt')):
    w=l.split()[0]
    if w not in rank: rank[w]=i
bad=set("""bitch whore sluts fucks fucky shits porno penis vulva dildo pussy cunts twats prick dicks boobs titty jizzs sperm semen negro nazis rapes raped rapist homos faggy gooks spick spics kikes dykes queer bimbo pimps horny slutty crack crapy""".split())
pool=[]
for w in five:
    r=rank.get(w)
    if r is None or r>30000 or w in bad: continue
    if w.endswith('s') and not w.endswith('ss') and (w[:-1] in en or (w.endswith('es') and w[:-2] in en)): continue
    if w.endswith('ed') and (w[:-2] in en or w[:-1] in en): continue
    pool.append((w,r))
rare=set('jqxzvkwy'); mid=set('bfghmpc')
def score(w,r):
    s=math.log(r+50)*1.0
    s+= (5-len(set(w)))*0.9
    s+= sum(1 for c in w if c in rare)*0.6 + sum(1 for c in w if c in mid)*0.2
    s+= 0.25*sum(1 for c in w if c in 'aeiou'==False)
    return s
pool.sort(key=lambda x:score(*x))
ans=[w for w,_ in pool]
print(len(five),len(ans),ans[:30],ans[len(ans)//2:len(ans)//2+20],ans[-30:],file=sys.stderr)
import os
extra=os.path.join(d,'wiktionary5.txt')
guess=set(five)|set(ans)
if os.path.exists(extra): guess|=set(w for w in open(extra).read().split() if len(w)==5 and w.isalpha() and w.isascii() and w.islower())
json.dump({'answers':''.join(ans),'guesses':''.join(sorted(guess))},open(sys.argv[2],'w'),separators=(',',':'))
