# Applique les decisions de Jacquot (2026-12-02) et contre-verifie (page + absence en BD).
import json, glob, re, os, sys, hashlib, html, urllib.request, collections, concurrent.futures as cf
sys.stdout.reconfigure(encoding="utf-8")
DB = r"C:\Users\jcaron\CLAUDE_CODE\portal-machine-v2\data\machines.json"
db = json.load(open(DB, encoding="utf-8"))
norm = lambda s: re.sub(r'[^a-z0-9]', '', str(s).lower())
cls = {}; rows = []
for f in sorted(glob.glob("out_g*.json")):
    d = json.load(open(f, encoding="utf-8"))
    for m in d["marques_recensees"]:
        cls[(m["type"], m["marque"])] = m.get("classe")
    for m in d["modeles"]:
        rows.append(dict(m, lot=os.path.basename(f)[4:6]))
POMPE_LIGNE = {"REED", "Blastcrete", "Olin Pump", "Mayco (Multiquip)"}
garde = []; ecarte = collections.Counter()
for r in rows:
    k = cls.get((r["type"], r["marque"]), "?")
    if r.get("statut") != "vu":
        ecarte["non_verifiable"] += 1; continue
    if k not in ("na_officiel", "na_douteux"):
        ecarte["classe " + str(k)] += 1; continue
    if r["type"] == "Pompe a Beton":
        t = json.dumps(r.get("specs_vues", {}), ensure_ascii=False).lower() + (r.get("note") or "").lower()
        if r["marque"] in POMPE_LIGNE or not any(w in t for w in ("mât", "mat ", "boom", "flèche", "placing")):
            ecarte["pompe sans mat"] += 1; continue
    if r["type"] == "Nacelle" and "Hy-Brid" in r["marque"]:
        ecarte["ciseaux Hy-Brid"] += 1; continue
    garde.append(r)
UA = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/128 Safari/537.36',
      'Accept-Language': 'en-US,en;q=0.9'}


def get(u):
    p = os.path.join("pages", hashlib.md5(u.encode()).hexdigest() + '.txt')
    if os.path.exists(p):
        return u, open(p, encoding='utf-8').read()
    try:
        r = urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=40)
        t = html.unescape(r.read(8_000_000).decode('utf-8', 'replace'))
    except Exception as e:
        t = '__ECHEC__ ' + str(e)[:120]
    open(p, 'w', encoding='utf-8').write(t)
    return u, t


os.makedirs("pages", exist_ok=True)
urls = sorted({r['url'] for r in garde if r.get('url')})
with cf.ThreadPoolExecutor(16) as ex:
    pages = dict(ex.map(get, urls))
idx = collections.defaultdict(set)
for t, fabs in db.items():
    for fb, ys in fabs.items():
        if fb.startswith("_"):
            continue
        for y, ms in ys.items():
            for m in ms:
                idx[(t, norm(m))].add(fb)
for r in garde:
    nm = norm(r["modele"])
    r["bd_meme_nom"] = sorted(idx.get((r["type"], nm), ()))
    t = pages.get(r.get("url"), "__ECHEC__")
    if t.startswith("__ECHEC__"):
        r["page"] = "ECHEC_HTTP"
    else:
        nt = norm(t)
        if nm in nt:
            r["page"] = "NOM_TROUVE"
        else:
            toks = [norm(k) for k in re.split(r'[\s/|]+', r["modele"]) if len(norm(k)) >= 2]
            r["page"] = "PARTIEL" if toks and all(k in nt for k in toks) else (
                "PAGE_JS_OU_VIDE" if len(nt) < 3000 else "NOM_ABSENT")
json.dump(garde, open("retenus.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print("ecartes:", dict(ecarte)); print("retenus:", len(garde))
c = collections.Counter((r["type"], r["page"]) for r in garde)
for k in sorted(c):
    print(" ", k, c[k])
print("deja en BD meme nom:", [(r["type"], r["marque"], r["modele"], r["bd_meme_nom"]) for r in garde if r["bd_meme_nom"]])
