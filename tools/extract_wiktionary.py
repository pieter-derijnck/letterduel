# Haalt alle Engelse woorden van 5 kleine letters uit de Wiktionary-data van kaikki.org
# (Wiktionary-inhoud, CC BY-SA 4.0). Neemt ook vervoegingen/meervouden mee.
# Gebruik:
#   curl -s https://kaikki.org/dictionary/English/kaikki.org-dictionary-English.jsonl \
#     | python tools/extract_wiktionary.py wiktionary5.txt
# Het bestand is ~3,5 GB, maar wordt gestreamd: er komt niets op schijf behalve de uitvoer.
import sys, json, re
ok = re.compile(r'^[a-z]{5}$')
skip_pos = {'name','abbrev','symbol','character','prefix','suffix','infix','interfix','affix','circumfix','phrase','proverb','punct','romanization','contraction'}
words=set(); n=0
for line in sys.stdin.buffer:
    n+=1
    try: e=json.loads(line)
    except Exception: continue
    if e.get('lang_code')!='en' or e.get('pos') in skip_pos: continue
    senses=e.get('senses') or []
    if senses and all(set(s.get('tags',[]))&{'misspelling','abbreviation','initialism','acronym'} for s in senses): continue
    w=e.get('word','')
    if ok.match(w): words.add(w)
    for f in e.get('forms') or []:
        fw=f.get('form',''); t=set(f.get('tags',[]))
        if ok.match(fw) and not t&{'table-tags','inflection-template','romanization','misspelling','obsolete'}: words.add(fw)
print(n, len(words), file=sys.stderr)
open(sys.argv[1],'w').write('\n'.join(sorted(words)))
