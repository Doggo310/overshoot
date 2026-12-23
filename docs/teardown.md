# Text-motion teardown (23 Dec 2026)

Read, not run. Clones: React Bits `af58003`, Magic UI `60fd1de`, Animata `452cc5f`, Fancy `adde0de`, Cult UI `d71b142`, Motion Primitives `120f64f`. npm: gsap 3.15.1, animejs 5.1.0, @vysmo/text 0.5.0, torph 0.2.0.

Path shorthand: **RB** = [react-bits](https://github.com/DavidHDev/react-bits) `src/ts-default/TextAnimations/`; **MU** = [magicui](https://github.com/magicuidesign/magicui) `apps/www/registry/magicui/`; **FC** = [fancy](https://github.com/danielpetho/fancy) `src/fancy/components/text/`; **MP** = [motion-primitives](https://github.com/ibelick/motion-primitives) `components/core/`; **AN** = [animata](https://github.com/codse/animata) `animata/text/`.

## Read this first

Two common assumptions are out of date.

- **"Component libraries ignore reduced motion and accessibility" is false for React Bits.** All 33 text pieces check reduced motion.
- **A seekable clock is not new by itself.** @vysmo/text has `.seek(0..1)`; GSAP and anime.js have timelines; the [Smear × Blur reel](https://github.com/niccolofanton/smear-blur-showreel) is deterministic, steps by 1/120 s and jumps with `#t=`; [Motion Studio](https://motion.dev/studio?r=x) scrubs and edits curves.

The opening is the combination: shader, simulation and DOM type on one clock, correct Chinese, and edited curves copied out free. I found no onion skins in any text tool here.

## Teardown

### React Bits: the one to beat
- **Has:** 33 text pieces, four code variants, CLI and copy. Live controls feed the Usage snippet, labelled "With your settings" (`src/components/code/CodeExample.jsx`). Values are kept in the URL.
- **Chinese:** `RB/BlurText/BlurText.tsx:283` is `text.split(' ')`, so in the default word mode a Chinese sentence animates as one block. In letter mode the "word" is `inline-flex` (:85) with no wrap set, so a long sentence should overflow (inferred).
- **Graphemes:** only 3 of 33 use `Intl.Segmenter` (RotatingText, TextType, TextCursor). Most use `Array.from`, which breaks family emoji. `RB/SplitFlapText/SplitFlapText.tsx:93` uses `split('')`; by default its flaps cycle A–Z and 0–9 (:71-72).
- **Clock:** no text piece exposes seek. RotatingText alone exposes an imperative handle. A 1/30 s frame-step timeline exists, but only in Texture Lab (`src/tools/texture-lab/components/LabTimeline.jsx:6`).
- **Motion blur:** CountUp's roll mode has speed-based Gaussian blur, capped at 5% of cell height (`RB/CountUp/CountUp.tsx:342`). Extra turns are capped at 3 (:182), and each column eases separately, so there is no true carry.
- **Physics:** FallingText uses rigid rectangles (`RB/FallingText/FallingText.tsx:280`).
- **Weight:** 10 files import gsap, 7 motion, 1 ogl, 1 matter-js. Gzipped: gsap 28.4 KB, ScrollTrigger 18.0 KB, SplitText 3.7 KB.
- **Licence:** MIT + Commons Clause; no redistribution "as a ported version" (`LICENSE.md:15`). Do not port from it.

### Magic UI
- **Has:** 18 text pieces checked; CLI and copy. I found no tuning panel in the site components.
- `MU/kinetic-text.tsx:33` uses `split("")`, which cuts surrogate pairs. `MU/text-animate.tsx` splits words on `/(\s+)/`, giving one block for Chinese.
- Reduced motion in 8 of 18. MorphingText has none, and its rAF loop has no visibility check (`MU/morphing-text.tsx:69-89`).
- HyperText scrambles in A–Z, and its in-view `setTimeout` is never cleared (`MU/hyper-text.tsx:109`).
- VideoText puts unescaped text into an SVG string (`MU/video-text.tsx:95`), so `&` or `<` should break the mask (inferred).

### Fancy Components
- **Has:** 24 files: variable-font proximity, letter swaps, scramble, underlines, text on a path. The most designerly taste of the group.
- 0 of 24 mention reduced motion. Three use a segmenter; scramble and letter-swap use `split("")` (`FC/scramble-hover.tsx:75,105`).

### Motion Primitives, Animata, Cult UI
- MP: no reduced-motion check in any text file; `MP/text-effect.tsx:135,165` splits with `split('')` and whitespace. SlidingNumber springs each digit separately (`MP/sliding-number.tsx:19-26`).
- AN: 45 files, many thin presets over one `text-animator.tsx`: fade, rise, blur, slide. No segmenter anywhere.
- [Cult UI](https://github.com/nolly-studio/cult-ui): `apps/www/registry/default/ui/text-animate.tsx:230,247` splits on spaces, then `split("")`.

### Aceternity UI, Skiper UI
- Aceternity [lists 16 text items](https://ui.aceternity.com/categories/text): split-flap board, encrypted text, flip words, typewriter, highlights. Its [Flip Words page](https://ui.aceternity.com/components/flip-words) offers a shadcn CLI and three props; no live controls seen.
- Skiper's [text-scroll piece](https://skiper-ui.com/v1/skiper31) needs framer-motion and lenis; the free version requires attribution.

### GSAP SplitText
- **Strong:** `Intl.Segmenter` for characters, automatic aria-label, re-split on resize and font load, full revert ([npm](https://www.npmjs.com/package/gsap) `src/SplitText.js:9,197,217,288`).
- **Weak:** words default to a space delimiter (`:79`). Staff on [Chinese line breaks](https://gsap.com/community/forums/topic/43139-splittext-problem-with-chinese-characters/): "SplitText wasn't designed with it in mind."

### Motion
- [`splitText`](https://motion.dev/docs/split-text) handles Chinese words, whole emoji and resize, but needs paid Motion+.
- [Motion Studio](https://motion.dev/studio?r=x): visual editing is free; writing changes to code is paid. Arrow keys [jump between keyframes](https://motion.dev/docs/studio-editing), not frames. The docs mention neither onion skins nor canvas.

### anime.js, @vysmo/text, Torph, Pretext
- [anime.js](https://animejs.com/documentation/text/splittext/textsplitter-settings/words/) splits words with `Intl.Segmenter`. Good baseline.
- **@vysmo/text is the closest rival in architecture:** zero third-party dependencies, 243 presets, ~3 KB claimed, segmenter, reduced motion, seek ([article](https://dev.to/thomasdolso/meet-vysmotext-243-text-animation-presets-in-3-kb-2318)). Weak points: jitter defaults to `Math.random` (`src/animate.ts:260`), so two mounts differ; no resize or font handling in `src/`; presets only recombine opacity, transform and blur. Its [Studio](https://vysmo.com/text/studio) describes rolling random presets, not a timeline.
- [Torph](https://www.npmjs.com/package/torph) morphs short labels, dependency-free. [Pretext](https://www.npmjs.com/package/@chenglou/pretext) does multilingual line layout without DOM reads; study it for piece (h).

### Theatre.js, animate.css
- Theatre has the right idea (sequence editor) but the public repo's last commit is April 2024; the README says work [moved to a private repo](https://github.com/theatre-js/theatre). Studio is AGPL. No text pieces.
- [animate.css](https://www.npmjs.com/package/animate.css) was last released before 2023: whole-element keyframes, no splitting; it does honour reduced motion.

### Codrops, Space Type Generator, others
- Codrops' [typography tag](https://tympanus.net/codrops/demos/?tag=typography) leans on GSAP and scroll. These are demos, not components.
- [Inflated Text](https://github.com/cullenwebber/three-inflated-text) plays a baked `text.glb` (`src/scenes/Scene.js`): the words cannot change and there is no simulation.
- [Smear × Blur](https://github.com/niccolofanton/smear-blur-showreel) is the craft bar for motion blur: McGuire reconstruction, 9–25 taps, 1/120 s exposure.
- [Space Type Generator](https://spacetypegenerator.com/) has strong taste, but a [third-party guide](https://lovableapp.org/blog/2026-spacetypegenerator-guide) reports no export and settings lost on refresh.

## 1. Already everywhere: avoid

| Effect | Seen in |
|---|---|
| Blur/fade/rise stagger | RB BlurText, MU TextAnimate, AN, vysmo |
| Scramble/decrypt | RB DecryptedText, MU HyperText, FC, Aceternity |
| Typewriter | RB, MU, FC, AN, Cult, Aceternity |
| Gradient, shine, aurora | RB, MU, AN, MP |
| Word rotate/flip | RB, MU, FC, MP, Aceternity |
| Number ticker | RB, MU, FC, MP, AN, Cult |
| Split-flap board | RB, Aceternity |
| Cursor-proximity variable font | RB, FC |
| Text on circle/curve, marquee | RB, MU, FC, MP |
| Particles into word | RB ParticleText |
| RGB glitch | RB, AN |
| Gooey blur morph | MU MorphingText |
| Falling rigid letters | RB FallingText |
| Ghost trails, extrusion | RB EchoText, DepthText; Codrops |
| Scroll word reveal | RB, MU, Codrops |

## 2. Bar to clear

1. Seeking to `t` directly, or by playing there, gives identical pixels.
2. Same seed and props give the same frame after a remount; no `Math.random` in render.
3. Scrubbing backwards works for every piece, simulations included.
4. Frame step is exactly 1/60 s; 0.1× shows no stepping.
5. 「你好，世界。」 splits into characters and words without spaces.
6. No line starts with ，。」 or ends with 「 at any width from 240 to 1600 px.
7. 👨‍👩‍👧, 🇹🇼 and é each stay one unit.
8. No clipped ink on `Ågjpq` or 「龜鬱」 at line-height 1.
9. Motion blur integrates a stated shutter angle; at 0° it is off.
10. Screen readers hear the sentence once, in order.
11. Reduced motion shows a designed still, not a blank or a frozen first frame.
12. Offscreen or hidden tab: zero rAF calls.
13. 50 mount/unmount cycles leave no listeners, observers or WebGL contexts.
14. Resize, DPR change and late fonts re-layout without restarting time.
15. Pasted code reproduces the edited curves and values, with zero dependencies, and works by touch.

## 3. The eight pieces, ranked

**1. (a) Two-word solid: stands out.** I found [OpenSCAD scripts](https://gist.github.com/bmsleight/9091c63965507f1508594de0ac2ce8e9) but no web component. *Push:* cast both words as shadows on two walls, so the trick reads without waiting for a turn; accept unequal lengths; warn when an intersection loses a stroke; pair Latin with 漢字.

**2. (h) Live copy-edit: stands out.** [Rough Notation](https://github.com/rough-stuff/rough-notation) and [Remotion's strike-through](https://www.remotion.dev/elements/text/) only decorate; I found nothing that marks and then reflows. *Push:* take before/after strings and derive the marks; obey Chinese line-break rules; use real proof symbols; output `<del>`/`<ins>`. It fails if the handwriting looks like a font.

**3. (d) Slit-scan: strong if honest.** Trails are common; [Framer's SlitScan](https://www.framer.com/marketplace/components/slitscan/) distorts images. *Push:* evaluate each row at its own time from the clock, with no frame history. That makes it scrubbable, which feedback versions are not. Let users draw the time map. Wavy output will read as a cheap displacement shader.

**4. (b) Embroidery: beautiful, not unique.** [SewnText](https://www.framer.com/marketplace/components/sewntext/) ($6) traces outlines with thread; [Embroidered Word Patches](https://21st.dev/@arlanoska/components/embroidered-word-patches.md) has satin stitch and lit fabric. *Push:* one continuous thread in real stitch order, following stroke direction, with anisotropic sheen and fabric pucker. The unravel must pull that same thread. That is the part neither listing mentions.

**5. (e) Soft-body letters: high ceiling, high risk.** The inflated look is crowded, but I found no component with arbitrary text and real simulation. *Push:* fixed step, recorded pointer input and checkpoints, or it breaks the clock promise; volume preservation, letter-to-letter contact, holes that stay open in 回.

**6. (f) Bokeh city: likely derivative.** Blur-to-sharp and particles-to-word are both clichés. *Push:* thin-lens circles sized by depth, cat's-eye at the edges, traffic moving behind, and lights that belong to a believable city before they spell anything.

**7. (g) Odometer: derivative at a glance.** Six libraries have one, and React Bits already blurs. *Push:* show the mechanism: drum curvature, 9→0 dragging its neighbour, analytic shutter integral. Best as proof of the workbench, next to a zero-blur onion skin.

**8. (c) Elastic grid: most derivative.** [Elastic Text](https://www.framer.com/marketplace/components/elastic-text/) is free and [Type Field](https://developers.openai.com/showcase/type-field) makes grid posters. *Push:* stretch strokes while holding their weight, and make it work on 漢字, where width axes are rare. Otherwise replace it.

## Not seen

- Aceternity component source (page capture had none); Skiper's repo (clone refused); `splitText` source (Motion+ only).
- Live motion: the Smear reel, Space Type Generator and vysmo Studio panel were blank or loading in my single look at each. Judgements there rest on source or text.
- One Codrops author page failed to load. DIA Studio's work was not examined.
- No performance, leak or screen-reader test was run. "I found none" means a few searches, not proof of absence.
- Rows citing web pages rely on summarised fetches, some cached.
