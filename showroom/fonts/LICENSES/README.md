# Font licences

Every file in this folder's parent is a modified version of an open font, under the SIL Open Font License 1.1. The originals come from
[google/fonts](https://github.com/google/fonts) at commit `ba5b6e57f9ba`.

| CSS family | Source font | Upstream version | Licence | Reserved Font Name |
| --- | --- | --- | --- | --- |
| OS Sans TC | [Noto Sans TC](https://github.com/google/fonts/tree/ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9/ofl/notosanstc) | 2.004-H2 | [OFL 1.1](notosanstc-OFL.txt) | Source |
| OS Serif TC | [Noto Serif TC](https://github.com/google/fonts/tree/ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9/ofl/notoseriftc) | 2.003-H1 | [OFL 1.1](notoseriftc-OFL.txt) | none declared |
| OS Round TC | [Chiron GoRound TC](https://github.com/google/fonts/tree/ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9/ofl/chirongoroundtc) | 1.002 | [OFL 1.1](chirongoroundtc-OFL.txt) | none declared |
| OS Lubrifont | [WDXL Lubrifont TC](https://github.com/google/fonts/tree/ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9/ofl/wdxllubrifonttc) | 2.001 | [OFL 1.1](wdxllubrifonttc-OFL.txt) | none declared |
| OS Hand TC | [Iansui](https://github.com/google/fonts/tree/ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9/ofl/iansui) | 1.012 | [OFL 1.1](iansui-OFL.txt) | none declared |
| OS Hand TC (characters Iansui lacks) | [LXGW WenKai TC](https://github.com/google/fonts/tree/ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9/ofl/lxgwwenkaitc) | 1.330 | [OFL 1.1](lxgwwenkaitc-OFL.txt) | none declared |
| OS Grotesk | [Inter Tight](https://github.com/google/fonts/tree/ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9/ofl/intertight) | 3.004 | [OFL 1.1](intertight-OFL.txt) | none declared |
| OS Wide | [Zalando Sans Expanded](https://github.com/google/fonts/tree/ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9/ofl/zalandosansexpanded) | 1.800 | [OFL 1.1](zalandosansexpanded-OFL.txt) | Zalando |
| OS Didone | [Bodoni Moda](https://github.com/google/fonts/tree/ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9/ofl/bodonimoda) | 2.005 | [OFL 1.1](bodonimoda-OFL.txt) | none declared |
| OS Tall | [Anton](https://github.com/google/fonts/tree/ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9/ofl/anton) | 2.116 | [OFL 1.1](anton-OFL.txt) | none declared |
| OS Mono | [Geist Mono](https://github.com/google/fonts/tree/ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9/ofl/geistmono) | 1.701 | [OFL 1.1](geistmono-OFL.txt) | none declared |
| OS B612 | [B612](https://github.com/google/fonts/tree/ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9/ofl/b612) | 1.008 | [OFL 1.1](b612-OFL.txt) | none declared |
| OS B612 Mono | [B612 Mono](https://github.com/google/fonts/tree/ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9/ofl/b612mono) | 1.008 | [OFL 1.1](b612mono-OFL.txt) | none declared |
| OS Barlow Cond | [Barlow Condensed](https://github.com/google/fonts/tree/ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9/ofl/barlowcondensed) | 1.408 | [OFL 1.1](barlowcondensed-OFL.txt) | none declared |
| OS Archivo | [Archivo](https://github.com/google/fonts/tree/ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9/ofl/archivo) | 2.001 | [OFL 1.1](archivo-OFL.txt) | none declared |

## Modifications

- Subset to the characters listed in `build_fonts.py`; the CJK families are cut into slices by `unicode-range`.
- Renamed: the internal family, full and PostScript names are the `OS ...` names. No reserved name is used. Upstream copyright, trademark, version and designer entries are kept; the licence entries state the OFL.
- CJK families: only these layout features are kept, where the source has them: `locl`, `ccmp`, `liga`, `calt`, `kern`, `mark`, `mkmk`, `palt`, `halt`, `chws`, `vert`, `vrt2`, `vkrn`, `vpal`, `vhal`, `vchw`, `tnum`, `pnum`, `lnum`. `locl` keeps the Traditional (Taiwan) forms only.
- Named instances removed from variable fonts; the axes themselves are kept in full.
- The LXGW WenKai TC characters in OS Hand TC use Iansui's line metrics, so mixing them does not move a line.
- Outlines and advance widths are unchanged. Fonts without smoothing settings for Windows (`gasp`, `prep`) get the standard ones. Files are compressed as WOFF2.

These files stay under the OFL when you reuse them: keep the matching `*-OFL.txt` with them, and do not sell the fonts on their own.
