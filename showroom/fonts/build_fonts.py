#!/usr/bin/env python3
"""Build the self-hosted "OS ..." web-font set of the Overshoot showroom.

    pip install fonttools brotli
    python3 -I build_fonts.py [--cache DIR] [--out DIR] [--only os-sans-tc,...]

What it does, in order:
  1. Downloads the original TTFs and OFL.txt files from google/fonts, pinned to
     one commit, and @fontsource-variable/noto-sans-tc (only its index.css is
     read, for the character frequency order). Everything is cached in --cache
     and checked against the SHA-256 values below.
  2. Works out the character set (see charset()): Big5 level 1, bopomofo, kana,
     punctuation, full-width forms, Latin, GB2312 level 1.
  3. Cuts each CJK family into slices:
        00     Latin + every punctuation mark + full-width forms
        01     bopomofo, kana, Latin Extended-A / pinyin, symbols
        02..   Traditional characters, most frequent first
        last   characters that only simplified text uses
     The Latin families are one file per style.
  4. Renames every font to its "OS ..." name (see rename()), writes woff2, then
     fonts.css, manifest.json and LICENSES/.

With --only, the other families' files are left alone, but fonts.css and
manifest.json are always rewritten for whatever is configured, so run a full
build before committing.
"""
import argparse, hashlib, io, json, math, re, subprocess, sys, tarfile, urllib.parse
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont, newTable
from fontTools.ttLib.tables.ttProgram import Program
from fontTools.varLib import instancer

COMMIT = "ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9"
GF = f"https://raw.githubusercontent.com/google/fonts/{COMMIT}/ofl/"
ORDER_URL = "https://registry.npmjs.org/@fontsource-variable/noto-sans-tc/-/noto-sans-tc-5.3.2.tgz"
ORDER_SHA = "bf66ba3d06ea75fb2d06cc5135796a4fdebd8f9923ce1347e6e56deb21e40765"

SLICE = 400  # target characters per CJK slice; a family with heavier outlines sets its own `slice`

# Layout features and language systems kept in the CJK fonts. `locl` matters even in a
# Traditional font: with lang="zh-Hant" it gives the unbroken two-em dash and, in Chiron,
# full-width quotes. Only the Traditional (Taiwan) forms are kept; Japanese, Korean,
# Mainland and Hong Kong variants would add second outlines to every slice.
CJK_SCRIPTS = [f"{s}.{l}" for s in ("DFLT", "latn", "grek", "cyrl", "hani", "kana", "bopo", "hang") for l in ("dflt", "ZHT")]
CJK_FEATURES = ["locl", "ccmp", "liga", "calt", "kern", "mark", "mkmk", "palt", "halt", "chws",
                "vert", "vrt2", "vkrn", "vpal", "vhal", "vchw", "tnum", "pnum", "lnum"]

CJK = [
    dict(id="os-sans-tc", family="OS Sans TC", dir="notosanstc", src="NotoSansTC[wght].ttf",
         name="Noto Sans TC", weight="100 900"),
    dict(id="os-serif-tc", family="OS Serif TC", dir="notoseriftc", src="NotoSerifTC[wght].ttf",
         name="Noto Serif TC", weight="200 900", slice=290),
    dict(id="os-round-tc", family="OS Round TC", dir="chirongoroundtc", src="ChironGoRoundTC[wght].ttf",
         name="Chiron GoRound TC", weight="200 900", slice=270),
    dict(id="os-lubrifont", family="OS Lubrifont", dir="wdxllubrifonttc", src="WDXLLubrifontTC-Regular.ttf",
         name="WDXL Lubrifont TC", weight="400"),
    # Iansui lacks some of the set; LXGW WenKai TC (drawn from the same parent,
    # Klee One) supplies those characters, with its line metrics set to Iansui's.
    dict(id="os-hand-tc", family="OS Hand TC", dir="iansui", src="Iansui-Regular.ttf",
         name="Iansui", weight="400", slice=350,
         fill=dict(dir="lxgwwenkaitc", src="LXGWWenKaiTC-Regular.ttf", name="LXGW WenKai TC")),
]
LATIN = [
    dict(id="os-grotesk", family="OS Grotesk", dir="intertight", src="InterTight[wght].ttf", name="Inter Tight", weight="100 900"),
    dict(id="os-wide", family="OS Wide", dir="zalandosansexpanded", src="ZalandoSansExpanded[wght].ttf", name="Zalando Sans Expanded", weight="200 900"),
    dict(id="os-didone", family="OS Didone", dir="bodonimoda", src="BodoniModa[opsz,wght].ttf", name="Bodoni Moda", weight="400 900", axes={'opsz': 96}),
    dict(id="os-tall", family="OS Tall", dir="anton", src="Anton-Regular.ttf", name="Anton", weight="400"),
    dict(id="os-mono", family="OS Mono", dir="geistmono", src="GeistMono[wght].ttf", name="Geist Mono", weight="100 900"),
    dict(id="os-b612-400", family="OS B612", dir="b612", src="B612-Regular.ttf", name="B612", weight="400"),
    dict(id="os-b612-400-italic", family="OS B612", dir="b612", src="B612-Italic.ttf", name="B612", weight="400", style="italic"),
    dict(id="os-b612-700", family="OS B612", dir="b612", src="B612-Bold.ttf", name="B612", weight="700"),
    dict(id="os-b612-mono-400", family="OS B612 Mono", dir="b612mono", src="B612Mono-Regular.ttf", name="B612 Mono", weight="400"),
    dict(id="os-b612-mono-700", family="OS B612 Mono", dir="b612mono", src="B612Mono-Bold.ttf", name="B612 Mono", weight="700"),
    dict(id="os-barlow-cond-500", family="OS Barlow Cond", dir="barlowcondensed", src="BarlowCondensed-Medium.ttf", name="Barlow Condensed", weight="500"),
    dict(id="os-barlow-cond-600", family="OS Barlow Cond", dir="barlowcondensed", src="BarlowCondensed-SemiBold.ttf", name="Barlow Condensed", weight="600"),
    dict(id="os-barlow-cond-700", family="OS Barlow Cond", dir="barlowcondensed", src="BarlowCondensed-Bold.ttf", name="Barlow Condensed", weight="700"),
    dict(id="os-archivo", family="OS Archivo", dir="archivo", src="Archivo[wdth,wght].ttf", name="Archivo", weight="100 900", stretch="62% 125%"),
]
SHA256 = {
    "intertight/InterTight[wght].ttf": "b81b73dcb64df3c230cabade7df6c5773bf863233f24c9ee51087519f1f88b6f",
    "intertight/OFL.txt": "50240ab035cf1b6b3307940235481d515c4b6de3ab1fa843dbe59e7892cb9d58",
    "zalandosansexpanded/ZalandoSansExpanded[wght].ttf": "e3f331b7125dfdcd202f2135c8b48a3766ba5c4fafaa6fedad1bf37b01d6fb3b",
    "zalandosansexpanded/OFL.txt": "411a22de2734b25584e4764f7212b004f241181ac04944a3bcee0e0371afe547",
    "bodonimoda/BodoniModa[opsz,wght].ttf": "550f5e34ee0a828d7941b1fe9bc58b34e5260d3f33a61532e6d0a0114e79a5cf",
    "bodonimoda/OFL.txt": "931dfe2e0cd3c9443295f5c1d754b8a8403bf060df50c1d5900267ade83d0046",
    "anton/Anton-Regular.ttf": "a4ba3a92350ebb031da0cb47630ac49eb265082ca1bc0450442f4a83ab947cab",
    "anton/OFL.txt": "ee67e6ee22790b7929f1a3769ca2801d565c64b5a9096942c1adf5596de9c9e4",
    "geistmono/GeistMono[wght].ttf": "d00e590b8eb3a59acc329b2d044fd143ae935090b7da33199ebee27cc7de8196",
    "geistmono/OFL.txt": "1781d2806a07d91c4edf4740b88449fab7d0eadad53f7c351b94cd4d4eb8c00f",
    "archivo/Archivo[wdth,wght].ttf": "0e094a7d3c7c4c25cf1310c4b30014f1dae9332220b1c2c88f4fa996f0b05053",
    "archivo/OFL.txt": "108b4e57c9c796d3d38d0428ca7ee39de47ad93187302718d9b2d8864b9b716b",
    "b612/B612-Bold.ttf": "91749541ac7b2c328b58832b7e2c4df809d7e2ba38d62a3a5aa3f8e38b271814",
    "b612/B612-Italic.ttf": "57fd8a0d3c8baf066f21c0a3034af277887a0b17b8c18cbbcc1c642640dd149f",
    "b612/B612-Regular.ttf": "139dce659100a83bf95b48474696e448bee95631ef84fd3d0437ced2bf33cf73",
    "b612/OFL.txt": "a815f65bc72d90494b01842d3171f7cb0f9f935e023d9cc260904d221ef1064a",
    "b612mono/B612Mono-Bold.ttf": "b467b1d19fdabed42be51d87e38c86645ceeff2f828f294775188d00d1fd68ca",
    "b612mono/B612Mono-Regular.ttf": "b98cb96cc8a6206dae08c063d60902df7e6d40f86139ebdb97256704253c9c69",
    "b612mono/OFL.txt": "a815f65bc72d90494b01842d3171f7cb0f9f935e023d9cc260904d221ef1064a",
    "barlowcondensed/BarlowCondensed-Bold.ttf": "e476562ec9c1e16cf16475895b511f08c804f438cc9a9f80a44ea50a0eeb5b65",
    "barlowcondensed/BarlowCondensed-Medium.ttf": "262bd143292ce479ee0cd09a42b47ab173fca8e9c6eb5ed0b5c8a845bc371d17",
    "barlowcondensed/BarlowCondensed-SemiBold.ttf": "7b619d14bc2327509a9ef32b0890f709626f7ecc9ff61191c2a4314c5499d2d9",
    "barlowcondensed/OFL.txt": "186d750eb496a4c17a76385f82be6aea2ac1cf2de074a811d63786cf374ea73f",
    "chirongoroundtc/ChironGoRoundTC[wght].ttf": "47cd5ff5153799d4c0d05bcc64da849e13b8eb842e46728a66bf2d52c480231f",
    "chirongoroundtc/OFL.txt": "7b9cc84fe1935d1418de4af57b4106038fb836b3a162e1b86507c7fc8543a759",
    "iansui/Iansui-Regular.ttf": "6e6340d80d618a42b48ade9370c34fa37a8210750c6fbc8efe65f23716538a2b",
    "iansui/OFL.txt": "ba756a625db54032da8e4c8e58a19519964b93fac04267ec15e14ee8c5cc82a5",
    "lxgwwenkaitc/LXGWWenKaiTC-Regular.ttf": "4fcc5aec11cbbf737b0cfab7b63796f7f280087a7a656b2f13342cd5e5318d95",
    "lxgwwenkaitc/OFL.txt": "4fff27d35db0e22cd81d58da6f20e09f415cf354a3338e3cf1fc0eb9222c7174",
    "notosanstc/NotoSansTC[wght].ttf": "864727d210d54f2537bbe23b3a839436c3992af72de9322af5270897246bd44f",
    "notosanstc/OFL.txt": "1c05c68c34f9708415aada51f17e1b0092d2cea709bf4a94cd38114f9e73d7d9",
    "notoseriftc/NotoSerifTC[wght].ttf": "0077e18f57c6908f4a000969880940bdb0dad057c0e8d98b49dc364c3d1b09c6",
    "notoseriftc/OFL.txt": "5e0da210fb04058a8c0087985d2d456b931c2579811a49655721d3cf0c36b6d6",
    "wdxllubrifonttc/OFL.txt": "048eba87d28b5d74c432cfa38ca44737e86a5508cf912c1b2cc211c45944e1d9",
    "wdxllubrifonttc/WDXLLubrifontTC-Regular.ttf": "acae31588d34ba66a51a6271209bdcbb6105962f0f77a74729e69e3938f96775",
}


# ---------------------------------------------------------------- downloads
def fetch(url, path, sha=None):
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(path.suffix + ".part")
        subprocess.run(["curl", "-sfL", "--retry", "3", "-o", str(tmp), url], check=True)
        tmp.rename(path)
    if sha and hashlib.sha256(path.read_bytes()).hexdigest() != sha:
        sys.exit(f"checksum mismatch: {path}")
    return path


def gf(cache, d, f):
    return fetch(GF + d + "/" + urllib.parse.quote(f), cache / d / f, SHA256.get(f"{d}/{f}"))


# ------------------------------------------------------------ character sets
def big5_level1():
    out = []
    for hi in range(0xA4, 0xC7):
        for lo in [*range(0x40, 0x7F), *range(0xA1, 0xFF)]:
            if 0xA440 <= (hi << 8 | lo) <= 0xC67E:
                out.append(ord(bytes([hi, lo]).decode("big5")))
    assert len(out) == 5401
    return out


def gb2312_level1():
    out = [ord(bytes([hi, lo]).decode("gb2312")) for hi in range(0xB0, 0xD8)
           for lo in range(0xA1, 0xFF) if not (hi == 0xD7 and lo > 0xF9)]
    assert len(out) == 3755
    return out


def frequency_order(tgz):
    """Google's Noto Sans TC slices are frequency groups: the highest-numbered one
    holds the most common characters. Returns {codepoint: rank}."""
    with tarfile.open(tgz) as t:
        css = t.extractfile("package/index.css").read().decode()
    groups = re.findall(r"/\* noto-sans-tc-\[(\d+)\]-wght-normal \*/.*?unicode-range:\s*([^;]+);", css, re.S)
    rank = {}
    for _, r in sorted(groups, key=lambda g: -int(g[0])):
        for part in r.split(","):
            a, _, b = part.strip()[2:].partition("-")
            for cp in range(int(a, 16), int(b or a, 16) + 1):
                rank.setdefault(cp, len(rank))
    return rank


def R(*pairs):
    return [c for a, b in pairs for c in range(a, b + 1)]


BASE = R((0x20, 0x7E), (0xA0, 0xFF), (0x152, 0x153), (0x2C6, 0x2C6), (0x2DA, 0x2DA), (0x2DC, 0x2DC),
         (0x2002, 0x2003), (0x2009, 0x200A), (0x2010, 0x2027), (0x2030, 0x2030), (0x2032, 0x2033),
         (0x2035, 0x2035), (0x2039, 0x203C), (0x2044, 0x2044), (0x20AC, 0x20AC), (0x2122, 0x2122),
         (0x2190, 0x2193), (0x2212, 0x2212), (0x2215, 0x2215),
         (0x3000, 0x3003), (0x3005, 0x3020), (0x3030, 0x3030), (0xFE10, 0xFE19), (0xFE30, 0xFE6B),
         (0xFF01, 0xFF60), (0xFFE0, 0xFFE6))
EXTRA = R((0x100, 0x17F), (0x192, 0x192), (0x1CD, 0x1DC), (0x1F8, 0x1F9), (0x1E3E, 0x1E3F), (0x2C7, 0x2C7), (0x2C9, 0x2CB),
          (0x2D8, 0x2DD), (0x391, 0x3A9), (0x3B1, 0x3C9), (0x2070, 0x209C), (0x2103, 0x2103), (0x2109, 0x2109),
          (0x2116, 0x2116), (0x2160, 0x216B), (0x2170, 0x217B), (0x2194, 0x2199), (0x21D2, 0x21D4),
          (0x2200, 0x222B), (0x2234, 0x2237), (0x2248, 0x2248), (0x2260, 0x2261), (0x2264, 0x2267),
          (0x2460, 0x2473), (0x2500, 0x2503), (0x2550, 0x2550), (0x2580, 0x258F), (0x25A0, 0x25A1),
          (0x25B2, 0x25B7), (0x25BC, 0x25C1), (0x25C6, 0x25C7), (0x25CB, 0x25CF), (0x25E2, 0x25E5),
          (0x2605, 0x2606), (0x2640, 0x2642), (0x2660, 0x266F), (0x2713, 0x2717),
          (0x3021, 0x3029), (0x3041, 0x3096), (0x3099, 0x309F), (0x30A0, 0x30FF), (0x3105, 0x312F), (0x31A0, 0x31BF),
          (0x3220, 0x3229), (0x3231, 0x3231), (0x32A3, 0x32A3), (0x3380, 0x33D5))
LATIN_SET = R((0x20, 0x7E), (0xA0, 0x17F), (0x192, 0x192), (0x218, 0x21B), (0x2C6, 0x2DD), (0x1E80, 0x1E85), (0x1E9E, 0x1E9E),
              (0x2002, 0x2044), (0x2070, 0x209C), (0x20A0, 0x20BF), (0x2100, 0x215F), (0x2190, 0x2199), (0x2202, 0x22C5),
              (0x25A0, 0x25FF), (0x2713, 0x2717), (0xFB01, 0xFB02))


def charset(rank):
    """(traditional, simplified-only), each most frequent first."""
    b5, gb = big5_level1(), gb2312_level1()
    trad = set(b5)
    # A few everyday characters sit in Big5 level 2 or outside Big5 altogether;
    # take those the frequency list places among its first 4,500 ideographs.
    top = [c for c in rank if 0x4E00 <= c <= 0x9FFF][:4500]
    def in_big5(c):
        try: chr(c).encode("big5hkscs"); return True
        except UnicodeEncodeError: return False
    trad |= {c for c in top if in_big5(c) and c not in gb}
    trad |= {ord(c) for c in "囧堃喆峯綉粧裏衞喫啓溫嘅咗唔嘢冇佢哋啲喺"}
    trad |= {ord(c) for c in "亻冂冖冫刂勹卩厶夂宀巛廴彐彡彳忄扌攴攵氵灬爫爿牜犭疒癶礻禸糹罒耂艹虍衤覀訁辶釒阝飠髟"}  # radicals, for exploded type
    simp = set(gb) - trad
    pos = {c: i for i, c in enumerate(b5 + gb)}
    key = lambda c: (rank.get(c, 1 << 20), pos.get(c, 1 << 20), c)
    return sorted(trad, key=key), sorted(simp, key=key)


# -------------------------------------------------------------- font surgery
def options(features, scripts):
    o = subset.Options()
    o.layout_features = features
    o.layout_scripts = scripts
    o.name_IDs = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 13, 14, 16, 17]
    o.name_languages = [0x409]
    o.notdef_outline = True
    o.hinting = True      # also keeps gasp/prep, which give smooth edges on Windows
    o.legacy_kern = False
    o.recalc_timestamp = False
    o.drop_tables += ["DSIG", "meta", "MATH"]
    return o


def cut(font, cps, features, scripts=("*",)):
    s = subset.Subsetter(options(features, list(scripts)))
    s.populate(unicodes=cps)
    s.subset(font)


def rename(font, cfg, origin):
    """New name table. Copyright (0), version (5), trademark (7) and credits (8, 9, 11)
    stay as upstream wrote them; the licence entries (13, 14) state the OFL, which one source left empty; every name a user or program sees becomes
    the "OS ..." name, so no Reserved Font Name (Noto Sans TC's OFL reserves 'Source') is used."""
    n = font["name"]
    if "fvar" in font:
        font["fvar"].instances = []       # named instances carry upstream PostScript names
    fam, w = cfg["family"], cfg["weight"]
    italic = cfg.get("style") == "italic"
    sub = {"500": "Medium", "600": "SemiBold", "700": "Bold"}.get(w, "Italic" if italic else "Regular")
    version = n.getDebugName(5) or ""
    ps = fam.replace(" ", "") + "-" + sub
    for i in (1, 2, 3, 4, 6, 10, 13, 14, 16, 17, 18, 21, 22, 25):
        n.removeNames(nameID=i)
    ribbi = sub in ("Regular", "Italic", "Bold")
    rows = {1: fam if ribbi else f"{fam} {sub}", 2: sub if ribbi else "Regular",
            3: f"{version};Overshoot;{ps}", 4: f"{fam} {sub}", 6: ps,
            10: f"Subset of {origin}, renamed for the Overshoot showroom.",
            13: "This Font Software is licensed under the SIL Open Font License, Version 1.1. "
                "This license is available with a FAQ at: https://openfontlicense.org",
            14: "https://openfontlicense.org"}
    if not ribbi:
        rows |= {16: fam, 17: sub}
    if "fvar" in font:
        rows[25] = fam.replace(" ", "")
    for i, v in rows.items():
        n.setName(v, i, 3, 1, 0x409)


def ensure_smooth(font):
    """Unhinted fonts need this gasp/prep pair or Windows draws them jagged at small sizes
    (the same fix as gftools fix-nonhinting). Google's own unhinted fonts already have it."""
    if "gasp" in font or "fpgm" in font:
        return
    font["gasp"] = gasp = newTable("gasp")
    gasp.version, gasp.gaspRange = 1, {0xFFFF: 15}
    if "prep" not in font:
        font["prep"] = prep = newTable("prep")
        prep.program = Program()
        prep.program.fromAssembly(["PUSHW[]", "511", "SCANCTRL[]", "PUSHB[]", "4", "SCANTYPE[]"])


def copy_line_metrics(font, ref):
    for t, keys in {"hhea": ("ascent", "descent", "lineGap"),
                    "OS/2": ("sTypoAscender", "sTypoDescender", "sTypoLineGap", "usWinAscent", "usWinDescent")}.items():
        for k in keys:
            setattr(font[t], k, getattr(ref[t], k))
    bit = 1 << 7
    font["OS/2"].fsSelection = font["OS/2"].fsSelection & ~bit | ref["OS/2"].fsSelection & bit


def save(font, path):
    font.flavor = "woff2"
    font.save(path)


def urange(cps):
    out, cps = [], sorted(cps)
    i = 0
    while i < len(cps):
        j = i
        while j + 1 < len(cps) and cps[j + 1] == cps[j] + 1:
            j += 1
        out.append(f"U+{cps[i]:X}" + (f"-{cps[j]:X}" if j > i else ""))
        i = j + 1
    return ",".join(out)


def chunks(seq, size):
    """Even slices, so the last one is never a stub."""
    k = max(1, round(len(seq) / size)) if seq else 0
    return [seq[math.floor(i * len(seq) / k):math.floor((i + 1) * len(seq) / k)] for i in range(k)]


def build_slice(job):
    master, out, cps, cfg, origin = job
    font = TTFont(master, recalcTimestamp=False)
    cut(font, cps, CJK_FEATURES, scripts=CJK_SCRIPTS)
    rename(font, cfg, origin)
    ensure_smooth(font)
    save(font, out)
    got = set(TTFont(out).getBestCmap())
    assert got == set(cps), (out, set(cps) ^ got)
    return str(out)


def record(cfg, path, cps, role, origin):
    return dict(family=cfg["family"], file=path.name, bytes=path.stat().st_size, chars=len(cps),
                weight=cfg["weight"], style=cfg.get("style", "normal"), stretch=cfg.get("stretch"),
                role=role, source=origin, unicodeRange=urange(cps))


def build_cjk(cfg, cache, out, trad, simp, pool):
    src = TTFont(gf(cache, cfg["dir"], cfg["src"]), recalcTimestamp=False)
    size = cfg.get("slice", SLICE)
    has = set(src.getBestCmap())
    if "axes" in cfg:                                      # optional axis limit, to save bytes
        src = instancer.instantiateVariableFont(src, cfg["axes"])
    pick = lambda seq: [c for c in seq if c in has]
    base = pick(BASE)
    extra = [c for c in pick(EXTRA) if c not in set(base)]
    plan = [("latin+punctuation", base), ("bopomofo+kana+symbols", extra)]
    plan += [("traditional", c) for c in chunks(pick(trad), size)]
    plan += [("simplified", c) for c in chunks(pick(simp), size)]
    # One cut down to the whole set first: slicing the smaller master is far quicker.
    cut(src, [c for _, p in plan for c in p], CJK_FEATURES, scripts=CJK_SCRIPTS)
    master = cache / "masters" / f"{cfg['id']}.ttf"
    master.parent.mkdir(exist_ok=True)
    src.save(master)
    jobs, rows = [], []
    for i, (role, cps) in enumerate(plan):
        p = out / f"{cfg['id']}-{i:02d}.woff2"
        jobs.append((master, p, cps, cfg, cfg["name"])); rows.append((p, cps, role, cfg["name"]))
    if "fill" in cfg:
        f = cfg["fill"]
        donor = TTFont(gf(cache, f["dir"], f["src"]), recalcTimestamp=False)
        dh = set(donor.getBestCmap())
        copy_line_metrics(donor, src)
        m2 = cache / "masters" / f"{cfg['id']}-fill.ttf"
        donor.save(m2)
        for role, seq in (("traditional", trad), ("simplified", simp)):
            for cps in chunks([c for c in seq if c not in has and c in dh], size):
                p = out / f"{cfg['id']}-{len(jobs):02d}.woff2"
                jobs.append((m2, p, cps, cfg, f["name"])); rows.append((p, cps, role + " (fill)", f["name"]))
    list(pool.map(build_slice, jobs))
    return [record(cfg, *r[:3], r[3]) for r in rows]


def build_latin(cfg, cache, out):
    font = TTFont(gf(cache, cfg["dir"], cfg["src"]), recalcTimestamp=False)
    if "axes" in cfg:                                      # an axis nobody here varies, pinned
        font = instancer.instantiateVariableFont(font, cfg["axes"])
        buf = io.BytesIO(); font.save(buf); buf.seek(0)    # settle the tables before cutting
        font = TTFont(buf, recalcTimestamp=False)
    cps = [c for c in LATIN_SET if c in font.getBestCmap()]
    feats = sorted({r.FeatureTag for t in ("GSUB", "GPOS") if t in font and font[t].table.FeatureList
                    for r in font[t].table.FeatureList.FeatureRecord} - {"aalt"})
    cut(font, cps, feats)
    rename(font, cfg, cfg["name"])
    p = out / f"{cfg['id']}.woff2"
    ensure_smooth(font)
    save(font, p)
    return [record(cfg, p, cps, "latin", cfg["name"])]


# ------------------------------------------------------------------- outputs
def write_css(rows, out):
    css = ["/* Overshoot web fonts. Generated by build_fonts.py; do not edit by hand.\n"
           "   Licences: LICENSES/README.md (all SIL OFL 1.1). */\n"]
    for r in rows:
        stretch = f"  font-stretch: {r['stretch']};\n" if r["stretch"] else ""
        css.append(f"/* {r['role']}, {r['chars']} characters */\n@font-face {{\n"
                   f"  font-family: \"{r['family']}\";\n  font-style: {r['style']};\n"
                   f"  font-weight: {r['weight']};\n{stretch}  font-display: swap;\n"
                   f"  src: url(\"./{r['file']}\") format(\"woff2\");\n  unicode-range: {r['unicodeRange']};\n}}\n")
    (out / "fonts.css").write_text("\n".join(css), encoding="utf-8")


def write_licences(cache, out):
    lic = out / "LICENSES"
    lic.mkdir(exist_ok=True)
    lines = ["# Font licences", "",
             "Every file in this folder's parent is a modified version of an open font, under the "
             "SIL Open Font License 1.1. The originals come from",
             f"[google/fonts](https://github.com/google/fonts) at commit `{COMMIT[:12]}`.", "",
             "| CSS family | Source font | Upstream version | Licence | Reserved Font Name |", "| --- | --- | --- | --- | --- |"]
    seen, entries = set(), []
    for c in CJK + LATIN:
        entries.append((c["family"], c["dir"], c["src"], c["name"]))
        if "fill" in c:
            f = c["fill"]
            entries.append((c["family"] + " (characters Iansui lacks)", f["dir"], f["src"], f["name"]))
    for fam, d, src, name in entries:
        if (fam, d) in seen:
            continue
        seen.add((fam, d))
        text = gf(cache, d, "OFL.txt").read_text(encoding="utf-8-sig")
        (lic / f"{d}-OFL.txt").write_text(text, encoding="utf-8")
        rfn = sorted(set(re.findall(r"with Reserved Font Names? ['\"“]([^'\"”]+)['\"”]", text)))
        ver = (TTFont(gf(cache, d, src), lazy=True)["name"].getDebugName(5) or "").split(";")[0].replace("Version ", "")
        lines.append(f"| {fam} | [{name}](https://github.com/google/fonts/tree/{COMMIT}/ofl/{d}) | {ver} | "
                     f"[OFL 1.1]({d}-OFL.txt) | {', '.join(rfn) or 'none declared'} |")
    lines += ["", "## Modifications", "",
              "- Subset to the characters listed in `build_fonts.py`; the CJK families are cut into slices by `unicode-range`.",
              "- Renamed: the internal family, full and PostScript names are the `OS ...` names. No reserved name is used. "
              "Upstream copyright, trademark, version and designer entries are kept; the licence entries state the OFL.",
              "- CJK families: only these layout features are kept, where the source has them: "
              + ", ".join(f"`{f}`" for f in CJK_FEATURES) + ". `locl` keeps the Traditional (Taiwan) forms only.",
              "- Named instances removed from variable fonts; the axes themselves are kept in full.",
              "- The LXGW WenKai TC characters in OS Hand TC use Iansui's line metrics, so mixing them does not move a line.",
              "- Outlines and advance widths are unchanged. Fonts without smoothing settings for Windows (`gasp`, `prep`) get the standard ones. Files are compressed as WOFF2.", "",
              "These files stay under the OFL when you reuse them: keep the matching `*-OFL.txt` with them, "
              "and do not sell the fonts on their own.", ""]
    (lic / "README.md").write_text("\n".join(lines), encoding="utf-8")


def main():
    ap = argparse.ArgumentParser()
    here = Path(__file__).resolve().parent
    ap.add_argument("--out", type=Path, default=here)
    ap.add_argument("--cache", type=Path, default=Path("/tmp/fontwork/cache"))
    ap.add_argument("--only", default="")
    a = ap.parse_args()
    a.cache.mkdir(parents=True, exist_ok=True)
    only = set(filter(None, a.only.split(",")))
    trad, simp = charset(frequency_order(fetch(ORDER_URL, a.cache / "order.tgz", ORDER_SHA)))
    print(f"traditional {len(trad)}, simplified only {len(simp)}")
    prev = json.loads((a.out / "manifest.json").read_text())["files"] if only else []
    rows = []
    with ProcessPoolExecutor() as pool:
        for cfg in CJK + LATIN:
            stem = re.compile(re.escape(cfg["id"]) + r"(-\d\d)?\.woff2$")
            if only and cfg["id"] not in only:
                got = [r | dict(unicodeRange=urange(TTFont(a.out / r["file"]).getBestCmap()))
                       for r in prev if stem.match(r["file"])]
            else:
                for old in a.out.glob("*.woff2"):
                    if stem.match(old.name): old.unlink()
                got = build_cjk(cfg, a.cache, a.out, trad, simp, pool) if cfg in CJK else build_latin(cfg, a.cache, a.out)
            rows += got
            print(f"{cfg['id']:22}{len(got):3} files {sum(r['bytes'] for r in got)/1024:8.0f} KB  "
                  f"{sum(r['chars'] for r in got):6} chars  {[r['bytes']//1024 for r in got]}", flush=True)
    write_css(rows, a.out)
    write_licences(a.cache, a.out)
    for r in rows:
        del r["unicodeRange"]             # fonts.css holds it; the manifest stays readable
    total = sum(r["bytes"] for r in rows)
    (a.out / "manifest.json").write_text(json.dumps(
        dict(totalBytes=total, fileCount=len(rows), files=rows), ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"total {len(rows)} files, {total/1048576:.2f} MB")


if __name__ == "__main__":
    main()
