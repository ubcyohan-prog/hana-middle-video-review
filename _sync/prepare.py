"""Prepare a one-way review update. No network access, git writes or deployment."""
import argparse
import hashlib
import json
import math
from pathlib import Path
import re
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parent.parent
FILES = ("index.html", "clips.js", "app.js")
FIELDS = set("""id start end scriptCue contextRange source title term meaning
expression line koLine before following context wordTimes wordTimingStatus
wordTailEnd wordPause embeddedOnly songTitle lineGloss provider embedUrl
officialUrl pbsClockDelay""".split())
PBS = ("https://player.pbs.org/portalplayer/2353425297/",
       "https://www.pbs.org/video/180-days-180-days-year-inside-american-high-school/")
SENSITIVE = re.compile(r"@|<|>|(?:https?://|javascript:|data:|/api/)|01[016789][- ]?\d{3,4}[- ]?\d{4}|(?:api[_-]?key|password|bearer|token)\s*[:= ]|sk-[A-Za-z0-9_-]{15,}", re.I)


def require(ok, why):
    if not ok:
        raise ValueError(why)


def digest(text):
    return hashlib.sha256(text.encode()).hexdigest()


def unique(pairs):
    obj = dict(pairs)
    require(len(obj) == len(pairs), "Duplicate JSON key")
    return obj


def declaration(text, name):
    matches = re.findall(r"^const " + name + r"=(.+);$", text, re.M)
    require(len(matches) == 1, "Expected one data declaration: " + name)
    return matches[0]


def fragment(text, start, end):
    require(text.count(start) == 1, "Review changed code at " + start)
    part, sep, _ = text[text.index(start):].partition(end)
    require(sep, "Missing end marker: " + end)
    return part


def validate(data):
    clips, rows, titles, notes = (data[n] for n in
        ("middleYoutubeClips", "middleRows", "middleTitles", "middlePhraseNotes"))
    numbers = {str(n) for n in range(1, 1201)}
    require(set(clips) == numbers and len(rows) == 1200 and len(titles) == 40, "Incomplete course")
    require(set(notes) <= numbers and all(isinstance(t, str) for t in titles), "Invalid notes/titles")
    for group in notes.values():
        for k, pairs in group.items():
            require(re.fullmatch(r"-?\d+", k) and all(isinstance(p, list) and len(p)==2 and
                    all(isinstance(v, str) for v in p) for p in pairs), "Invalid phrase")
    def numeric(x):
        return type(x) in (int, float) and math.isfinite(x)
    total = 0
    for i, row in enumerate(rows, 1):
        c = clips[str(i)]
        err = f"Check clip {i}"
        require(len(row)==4 and row[0]==i and all(isinstance(v,str) for v in row[1:]), err)
        require(c["term"] == row[1] or (c["term"],row[1]) ==
                ("be interested in","be[become] interested in"), err)
        require(set(c) <= FIELDS and c["source"] and c["title"] and c["meaning"], err)
        if c.get("provider") == "pbs-native":
            require(i==43 and (c["embedUrl"],c["officialUrl"])==PBS and "id" not in c, err)
        else:
            require(not {"provider","embedUrl","officialUrl"} & set(c)
                    and re.fullmatch(r"[\w-]{11}", c["id"], re.ASCII), err)
        require(all(len(c[k]) == 3 and all(isinstance(t,str) for t in c[k])
                    for k in ("line","koLine")) and c["line"][1].strip() and "".join(c["koLine"]).strip(), err)
        if "expression" in c:
            require(set(c["expression"]) == {"en","ko"}, err)
        extra = c["before"] + c.get("following", [])
        require(all(set(r)=={"en","ko"} and bool(r["en"].strip()) == bool(r["ko"].strip()) for r in extra), err)
        tokens = len("".join(c["line"]).split()) + sum(len(r["en"].split()) for r in extra)
        times = c["wordTimes"]
        require(numeric(c["start"]) and numeric(c["end"]) and 0 <= c["start"] < c["end"], err)
        require(tokens == len(times) > 0 and all(numeric(t) and c["start"] <= t < c["end"] for t in times)
                and times == sorted(times), err)
        total += len(times)
    raw = json.dumps(data, ensure_ascii=False, allow_nan=False)
    for url in PBS:
        raw = raw.replace(url, "")
    require(not SENSITIVE.search(raw) and '"__proto__"' not in raw, "Review sensitive or unsafe data")
    return total


def prepare(source, version, dest):
    state = json.loads((ROOT/"_sync/state.json").read_text())
    if version <= state["version"]:
        print("No newer release")
        return
    require(not dest.exists() and not dest.is_symlink(), "Use a new output directory")
    files = {f:(ROOT/f).read_text() for f in FILES}
    require({k:digest(v) for k,v in files.items()} == state["sha256"], "Manual review edits: do not overwrite")
    live = source.read_text()
    names = ("middleYoutubeClips","middleRows","middleTitles","middlePhraseNotes")
    raw = {k:declaration(live,k) for k in names}
    data = {k:json.loads(v,object_pairs_hook=unique) for k,v in raw.items()}
    total = validate(data)
    # Never import executable code from a new deployment.
    html, app = files["index.html"], files["app.js"]
    player = (fragment(live, "function middlePhraseNote(", "const middleSingleArt=") +
              fragment(live, "let ytReady;", "function openClips("))
    require(app[app.index("function middlePhraseNote("):] == player, "Review player changes separately")
    for start,end in [(" if(w.middle){\n  const original=middleYoutubeClips", " const c=officialClips.find(x=>x.n===w.n);"),
                      ("function clipTime(", "function completeStudyHead(")]:
        require(fragment(live,start,end) == fragment(html,start,end), "Review playback UI changes separately")
    old = {"middleYoutubeClips":files["clips.js"].split("=",1)[1].strip()[:-1]}
    old.update({k:declaration(app if k=="middlePhraseNotes" else html,k) for k in names[1:]})
    changes = [k for k in names if json.loads(old[k]) != data[k]]
    new = files.copy()
    for name in changes:
        f = {"middleYoutubeClips":"clips.js","middlePhraseNotes":"app.js"}.get(name,"index.html")
        text = new[f]
        require(text.count(old[name])==1,"Ambiguous data replacement")
        new[f] = text.replace(old[name],json.dumps(data[name],ensure_ascii=False,separators=(",",":")))
    if changes:
        html = new["index.html"]
        for f in ("clips.js","app.js"):
            tag = "./"+f+"?v="
            prior = tag+digest(files[f])[:12]
            require(html.count(prior)==1,"Unexpected cache reference")
            html = html.replace(prior,tag+digest(new[f])[:12])
        for prefix in ("중등 실력 영상 검수 · v","검수용 v"):
            prior = prefix+str(state["content_version"])
            require(html.count(prior)==1,"Unexpected review version")
            html = html.replace(prior,prefix+str(version))
        new["index.html"] = html
        state["content_version"] = version
    with tempfile.TemporaryDirectory() as td:
        for f,text in new.items():
            (Path(td)/f).write_text(text)
            js = text.split("<script>")[-1].split("</script>")[0] if f=="index.html" else text
            subprocess.run(["node","--check"],input=js,text=True,check=True,cwd=td,capture_output=True)
        subprocess.run(["node",str(ROOT/"_sync/check.cjs")],cwd=td,check=True,timeout=60)
    require(json.loads(new["clips.js"].split("=",1)[1].strip()[:-1])==data[names[0]],"Data mismatch")
    state.update(version=version,timestamps=total,sha256={k:digest(v) for k,v in new.items()})
    (dest/"_sync").mkdir(parents=True)
    for f,text in new.items():
        if files[f] != text:
            (dest/f).write_text(text)
    (dest/"_sync/state.json").write_text(json.dumps(state,indent=2,sort_keys=True)+"\n")
    print("Validated", version, changes or "state only")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("source", type=Path)
    parser.add_argument("version", type=int)
    parser.add_argument("dest", type=Path)
    args = parser.parse_args()
    prepare(args.source, args.version, args.dest)
