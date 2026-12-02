# Convertit retenus.json (+ out_excav_specs.json) en a_importer.json au format du portail.
# Decisions de Jacquot du 2026-12-02 (tournee des marques absentes).
import json, re, sys, collections, os
sys.stdout.reconfigure(encoding="utf-8")
R = json.load(open("retenus.json", encoding="utf-8"))
EXS = {}
if os.path.exists("out_excav_specs.json"):
    for x in json.load(open("out_excav_specs.json", encoding="utf-8")):
        EXS[(x["marque"], x["modele"])] = x

NOMS = {
    "Epsilon (Palfinger)": "Epsilon", "Jonsered (Hiab)": "Jonsered", "PM (Tadano)": "PM",
    "Weiler (Prentice)": "Weiler", "Petersen Industries": "Petersen",
    "Aquatech (Hi-Vac Corporation)": "Aquatech", "X-Vac (Hi-Vac Corporation)": "X-Vac",
    "Guzzler (Federal Signal)": "Guzzler", "Huber (Keith Huber)": "Keith Huber",
    "MTS (Mobile Tiefbau Saugsysteme)": "MTS", "Sewer Equipment (SEC) / RAMVAC": "Sewer Equipment (SEC)",
    "Westech Vac Systems": "Westech", "Presvac Systems": "Presvac", "Transway Systems": "Transway",
    "UNIC (Furukawa) / SPYDERCRANE": "UNIC", "Valla (Manitex)": "Valla",
    "Trackless (Federal Signal)": "Trackless", "Belarus (MTZ)": "Belarus",
}
# Decision « Kubota TLB en Retro » = M62, L47, B26 (le BX23S reste sous Tracteur).
SAUTER = {("Retrocaveuse", "Kubota", "BX23S")}
NOTE_DOUTEUX = "Distribution nord-américaine à confirmer (tournée des marques 2026-12-02)."
AC = "A completer"
TAIL = {"_note_tech_texte": "", "_note_tech_auteur": "", "_note_tech_date": "", "_actif": "Oui"}


def num(s):
    return float(s.replace(" ", "").replace(",", "")) if s else None


def kg_de(txt):
    """Premier poids lisible -> kg (accepte kg, t, lb). None si rien de sur."""
    if not txt:
        return None
    t = str(txt).replace(" ", " ").replace("\xa0", " ")
    m = re.search(r"(\d[\d ,]*\.?\d*)\s*(kg|t\b|tonnes?|lbs?|lb)", t, re.I)
    if not m:
        return None
    brut = m.group(1).rstrip(",. ")
    if re.fullmatch(r"\d{1,3}(\.\d{3})+", brut.replace(" ", "")):   # 7.084 lb, 9.300 kg = milliers
        brut = brut.replace(".", "")
    v, u = num(brut), m.group(2).lower()
    if v is None:
        return None
    if u.startswith("lb"):
        return round(v * 0.45359237)
    if u in ("t",) or u.startswith("tonne"):
        return round(v * 1000)
    return round(v)


def kw_de(txt):
    """Premiere valeur du texte ; unite = kW si « kw » y figure, sinon hp. Le chiffre qui suit
    « @ » ou « / » est un regime (rpm), jamais une puissance."""
    if not txt:
        return None, None
    t = str(txt)
    m = re.search(r"(\d+(?:[.,]\d+)?)", t)
    if not m:
        return None, None
    x = float(m.group(1).replace(",", "."))
    if re.search(r"kw", t, re.I):
        kw = x; hp = kw * 1.34102
    elif re.search(r"hp|ch", t, re.I):
        hp = x; kw = hp / 1.34102
    else:
        return None, None
    return kw, hp


def classe(kg, cls_fab):
    c = (cls_fab or "").lower()
    if "mini" in c and (kg is None or kg <= 6100):
        return "Mini"
    if kg is None:
        return AC
    for lim, nom in ((6000, "Mini"), (10000, "Compact"), (14000, "120"), (20000, "200"), (29000, "270"),
                     (40000, "300"), (55000, "400"), (70000, "500"), (100000, "700-800")):
        if kg <= lim:
            return nom
    return "1000+"


def v(sp, k):
    x = sp.get(k)
    return str(x).strip() if x not in (None, "") else AC


def excav(r):
    sp = dict(r["specs_vues"]); x = EXS.get((r["marque"], r["modele"]), {})
    notes = []
    poids_txt = sp.get("Poids operationnel") or x.get("poids")
    if x.get("poids") and x.get("poids_type") and x["poids_type"] != "operationnel":
        notes.append("Poids publié = poids de %s (%s)." % (x["poids_type"], x["poids"]))
    kg = kg_de(poids_txt)
    kw, hp = kw_de(sp.get("Puissance moteur") or x.get("puissance"))
    trac = (sp.get("Type de traction") or x.get("traction") or "").lower()
    trac = "Roue" if ("roue" in trac or "wheel" in trac or "pneu" in trac) else ("Chenille" if trac else AC)
    if "wheel" in (sp.get("Classe machine") or "").lower():
        trac = "Roue"
    boom = sp.get("Type de boom", "")
    boom = ("Boom 2 parties (articule)" if (trac == "Roue" or "2 parties" in boom) else
            ("Boom triple" if "triple" in boom.lower() else AC))
    sw = (sp.get("Swing boom") or x.get("swing_boom") or "").lower()
    sw = "Oui" if sw.startswith("o") or sw.startswith("y") else ("Non" if sw.startswith("n") else AC)
    lev = kg_de(sp.get("Capacite max de levage"))
    e = {
        "Flag": "FALSE",
        "Puissance moteur (kW / HP)": ("%s kW / %s HP" % (round(kw, 1), round(hp))) if kw else "",
        "Type de traction": trac, "Type de boom": boom,
        "Longueur de fleche (m / pi)": str(x.get("fleche") or ""), "Longueur de stick (m / pi)": str(x.get("stick") or ""),
        "Swing boom": sw, "Voltage machine (V/type)": AC,
        "Capacite max de levage (kg / lbs)": ("%d kg / %d lbs" % (lev, round(lev / 0.45359237))) if lev else "",
        "Poids operationnel (kg / lbs)": ("%d kg / %d lbs" % (kg, round(kg / 0.45359237))) if kg else "",
        "Classe machine": classe(kg, sp.get("Classe machine")), "Test Robin": "",
    }
    return e, notes


def autre(r):
    t, sp = r["type"], r["specs_vues"]; notes = []
    if t == "Retrocaveuse":
        e = {k: v(sp, k) for k in ("Puissance moteur", "Profondeur fouille max", "Hauteur chargement",
                                   "Godet chargeur", "Force cavage", "Poids operationnel")}
        e["Test Robin"] = ""
    elif t == "Telehandler":
        e = {k: v(sp, k) for k in ("Capacite max", "Hauteur levee max", "Portee avant max", "Puissance moteur",
                                   "Poids operationnel")}
        b = (sp.get("Base rotative") or "").lower()
        e["Base rotative"] = "Oui" if b.startswith("o") else ("Non" if b.startswith("n") else AC)
        p = (sp.get("Pattes stabilisatrices") or "").lower()
        e["Pattes stabilisatrices"] = "Oui" if p.startswith("o") else ("Non" if p.startswith("n") else AC)
    elif t in ("Camion Girafe (Boom Truck)", "Camion Vacuum"):
        e = {"Longueur de boom": v(sp, "Longueur de boom"), "Nombre de sections de boom": v(sp, "Nombre de sections de boom"),
             "Angle de rotation": v(sp, "Angle de rotation"), "Voltage": AC}
        for k in ("Capacite", "Capacite debris/eau"):
            if sp.get(k):
                notes.append("%s publiée : %s." % ("Capacité" if k == "Capacite" else "Capacité débris/eau", sp[k]))
    elif t == "Grue Mobile":
        ty = (sp.get("type") or "").lower()
        e = {"Capacite max": v(sp, "Capacite max"), "Fleche telescopique": v(sp, "Fleche telescopique"),
             "Hauteur max": v(sp, "Hauteur max"), "Essieux": "Chenilles" if ("chenill" in ty or ty.endswith("crawler")) else AC,
             "Puissance moteur": v(sp, "Puissance moteur"), "Voltage machine (V/type)": AC, "Contrepoids max": v(sp, "Contrepoids max")}
        if sp.get("type"):
            notes.append("Type publié : %s." % sp["type"])
    elif t == "Nacelle":
        c = (sp.get("Categorie") or "").lower()
        cat = ("Araignée (chenilles)" if "araign" in c else "Nacelle sur camion" if "camion" in c else
               "Mât vertical" if "mat" in c else "Flèche articulée" if "articul" in c else
               "Flèche télescopique" if "telesc" in c else AC)
        hp_ = sp.get("Hauteur plateforme (pi)")
        m = re.search(r"(\d+\.?\d*)\s*ft", hp_ or "")
        e = {"Categorie": cat, "Hauteur plateforme (pi)": m.group(1) if m else AC, "Nb sections fleche": "n/d",
             "Voltage": AC, "Nb sections telescopiques": "n/d", "Longueur telescopique": "n/d", "Note": ""}
        for k in ("Hauteur de travail (publiee)", "Hauteur (plage publiee)", "Hauteur (publiee)"):
            if sp.get(k):
                e["Note"] = "Hauteur de travail publiée : %s" % sp[k]
        if "camion" in c and "(" in c:
            notes.append("Catégorie fabricant : %s." % sp["Categorie"])
    elif t == "Foreuse":
        e = {"Diametre forage": v(sp, "Diametre forage"), "Profondeur max": v(sp, "Profondeur max"),
             "Type de mat (lead/kelly)": AC, "Longueur du mat": AC, "Longueur du kelly": AC,
             "Puissance moteur": v(sp, "Puissance moteur"), "Poids operationnel": v(sp, "Poids operationnel"),
             "Type": v(sp, "Type")}
        for k in ("Couple", "Longueur max de pieu"):
            if sp.get(k):
                notes.append("%s publié(e) : %s." % (k, sp[k]))
    elif t == "Tracteur":
        e = {"Capacite de levage": v(sp, "Capacite de levage"), "Gage port": AC,
             "Puissance moteur": v(sp, "Puissance moteur"), "Poids operationnel": v(sp, "Poids operationnel")}
    elif t == "Pompe a Beton":
        e = {"Type": v(sp, "Type"), "Nombre de sections": v(sp, "Nombre de sections"), "Type de pliage": v(sp, "Type de pliage"),
             "Longueur de chaque section": AC, "Voltage machine (V/type)": AC, "Type de rotation": AC,
             "Console operateur": AC, "E-stop": AC, "Notes": "", "Section telescopique": AC}
    else:
        raise ValueError(t)
    return e, notes


cls = {}
import glob
for f in glob.glob("out_g*.json"):
    for m in json.load(open(f, encoding="utf-8"))["marques_recensees"]:
        cls[(m["type"], m["marque"])] = m.get("classe")
out = []; vus = set()
for r in R:
    fab = NOMS.get(r["marque"], r["marque"])
    mod = re.sub(r"\s+", " ", r["modele"]).strip()
    if (r["type"], fab, mod) in SAUTER:
        continue
    cle = (r["type"], fab, mod.lower())
    if cle in vus:
        continue
    vus.add(cle)
    e, notes = (excav(r) if r["type"] == "Excavatrice" else autre(r))
    e.update(TAIL)
    if cls.get((r["type"], r["marque"])) == "na_douteux":
        notes.insert(0, NOTE_DOUTEUX)
    out.append({"type": r["type"], "fab": fab, "modele": mod, "annees": [2025, 2026], "specs": e,
                "notes": " ".join(notes), "source": r["url"], "page": r["page"]})
json.dump(out, open("a_importer.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
c = collections.Counter(o["type"] for o in out)
print(len(out), dict(c))
ex = [o for o in out if o["type"] == "Excavatrice"]
print("excav sans poids:", sum(1 for o in ex if not o["specs"]["Poids operationnel (kg / lbs)"]),
      "classes:", collections.Counter(o["specs"]["Classe machine"] for o in ex))
print("nacelle cat:", collections.Counter(o["specs"]["Categorie"] for o in out if o["type"] == "Nacelle"))
