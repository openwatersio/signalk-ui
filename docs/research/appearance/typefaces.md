# Widget typeface candidates

Which fonts suit numbers read from across a cockpit?

- **Examined:** font files, licenses and rendered samples, and what instrument makers publish. The day wasn't recorded. The note was written on 2026-12-28.
- **Versions:** the Google Fonts source files. Their versions weren't recorded.
- **Informs:** [the widget spec](../../specs/widgets.md#layout-belongs-to-the-host)

**Decided on 2026-12-28: Roboto Flex, for widgets on the web, iOS and Android.** It is bundled as two fixed weights, medium and semibold, at its default width and optical size. [The widget spec](../../specs/widgets.md#layout-belongs-to-the-host) has the rule.

The rest is the comparison behind that choice, made while widgets were set in Barlow. It ranks Roboto Condensed first and Roboto Flex second. The shapes are in [specimen.html](typefaces/specimen.html).

## Recommendation

A condensed face ranks first.

1. **Roboto Condensed.** Its 1 is a plain angled flag with no foot. Its digits are tabular by default. It is narrower than Barlow (0.93), so a number that is limited by its tile's width draws about 7% larger. It has the plain 7 and open 6 and 9 of Roboto, in a 372 KB variable file. The catch: it looks like Android, and its narrower counters may read worse than a normal width in sun or at small sizes. Nobody has tested that.
2. **Roboto Flex.** The same kind of design at normal width (1.03), with the same 1 and default tabular digits. Take it if Roboto Condensed looks too tight. It has a width axis to set a width in between. The catch: it looks like Android, and the file is 1.7 MB.
3. **Inter.** Clean, familiar, open shapes, and no 1 that can be read as anything else. The catch: its tabular 1 has a foot, and it is 13% wider than Barlow, so a number that fills its tile draws about 12% smaller.

For a third choice that does not look like Roboto and has no foot on the 1, look at Hanken Grotesk. It is tabular by default and nearly Barlow's width (1.02). The flag of its 1 is flat, and its 6 and 9 have straight tails.

The first thing to decide is which 1 you want. In tabular mode, most fonts give the 1 a foot so it fills its cell (Inter, Geist, Figtree, Reddit Sans, Source Sans 3 and others). Roboto, Roboto Condensed, Noto Sans, Hanken Grotesk and Barlow in all three widths do not. A footless 1 leaves more white space around it in a value like 1,111.1.

Barlow also has a small downward spur on the top bar of its 7, and rounded-rectangle 6 and 9 with ends that curl in. These may be part of what bothers you.

## Candidates

All are under the [SIL Open Font License 1.1](https://openfontlicense.org), which allows bundling in the web app and both native apps. All are on Google Fonts. "Width" is the width of "12.8" against Barlow at the same digit height. Lower is narrower. "1" is the 1 that shows with tabular figures on.

| Rank | Font and source | Variable | Tabular figures | Its 1 | Width | Weaknesses |
|---|---|---|---|---|---|---|
| Base | [Barlow](https://github.com/jpt/barlow) | No | `tnum` | Short flag, no foot | 1.00 | The 1 and 7. Curled 6 and 9 |
| Base | [Barlow Semi Condensed](https://github.com/jpt/barlow) | No | `tnum` | Same as Barlow | 0.93 | Same shapes as Barlow, so it does not fix the complaint |
| Base | [Barlow Condensed](https://github.com/jpt/barlow) | No | `tnum` | Same as Barlow | 0.86 | Same shapes as Barlow, so it does not fix the complaint. The 0 is as wide as the capital O |
| 1 | [Roboto Condensed](https://github.com/googlefonts/roboto-classic) | Yes: weight | Default | Angled flag, no foot | 0.93 | Looks like Android. Narrow counters |
| 2 | [Roboto Flex](https://github.com/TypeNetwork/Roboto-Flex) | Yes: weight, width, optical size and more | Default | Angled flag, no foot | 1.03 | Looks like Android. 1.7 MB variable file. [Roboto](https://github.com/googlefonts/roboto-classic) is nearly the same design, 477 KB, width 1.04, and has `tnum` |
| 3 | [Inter](https://github.com/rsms/inter) | Yes: weight, optical size | `tnum` | Angled flag and foot | 1.13 | Wide. Under `tnum` the hyphen is as wide as a digit, so "-4.2" has a gap |
| 4 | [Hanken Grotesk](https://github.com/marcologous/hanken-grotesk) | Yes: weight | Default | Flat flag, no foot | 1.02 | Flat flag. Straight 6 and 9 tails. Square period |
| 5 | [Noto Sans](https://github.com/notofonts/latin-greek-cyrillic) | Yes: weight, width | Default | Angled flag, no foot | 1.03 | Plain to the point of anonymous. 2 MB variable file |
| 6 | [Source Sans 3](https://github.com/adobe-fonts/source-sans) | Yes: weight | Default | Curved flag and foot | 1.05 | Small digits for its point size. Reserved Font Name "Source" |
| 7 | [Reddit Sans Condensed](https://github.com/reddit/redditsans) | Yes: weight | `tnum` | Angled flag and foot | 0.93 | Foot on the 1. Straight 6 and 9 tails |
| 8 | [Geist](https://github.com/vercel/geist-font) | Yes: weight | `tnum` | Flat flag and foot | 1.08 | The tabular 1 looks heavy and square. It is already the web UI's font, but not the apps' |
| 9 | [IBM Plex Sans Condensed](https://github.com/IBM/plex) | No | Default | Angled flag and foot | 1.00 | Notched 7, angular 6 and 9: odd features. Reserved Font Name "Plex" |
| 10 | [Figtree](https://github.com/erikdkennedy/figtree) | Yes: weight | `tnum` | Curved flag and foot | 1.12 | Wide. Loose spacing around the 1 |
| 11 | [Reddit Sans](https://github.com/google/fonts/tree/main/ofl/redditsans) | Yes: weight | `tnum` | Angled flag and foot | 1.06 | Straight 6 and 9 tails |
| 12 | [Sofia Sans Condensed](https://github.com/lettersoup/Sofia-Sans) | Yes: weight | `tnum` | Angled flag and foot | 1.01 | Small digits for its point size, so it is no narrower than Barlow at the same digit height. Loose spacing. Spur on the 7, like Barlow |
| 13 | [B612](https://github.com/polarsys/b612) | No, regular and bold only | Default | Notched flag and foot | 1.12 | Quirky shapes at large sizes. No medium or semibold, which the widgets use |

In every row but Barlow Condensed the 0 is narrower than the capital O. All have regular through bold except where noted.

## Left out

- **SF Pro** (and SF Compact, SF Rounded): [Apple's license](https://developer.apple.com/fonts/) limits it to software on Apple platforms, so it can't ship on web or Android.
- **No tabular figures:** DM Sans, Albert Sans, Libre Franklin, Inclusive Sans.
- **Tabular figures that don't line up:** Red Hat Text and Display keep one digit wider at semibold. Schibsted Grotesk widens the decimal point to a full digit.
- **Odd or weak digits:** Mona Sans (slashed zero), Plus Jakarta Sans and SUSE (the 1 can read as an l).
- **Wide, loose or no better than one above:** Manrope, Public Sans, Outfit, Sora, Onest, Overpass, Instrument Sans, Archivo, Work Sans, Host Grotesk, Rethink Sans, IBM Plex Sans (regular width).

## Putting a font in the three apps

- **Tabular figures.** SwiftUI's `monospacedDigit()` switches them on when the font has them and [leaves the font unchanged when it doesn't](https://developer.apple.com/documentation/swiftui/font/monospaceddigit()). Compose uses `fontFeatureSettings = "tnum"`. The widget code already uses both ([WidgetBody.swift](../../../ios/SignalK/WidgetBody.swift), [Parts.kt](../../../android/app/src/main/kotlin/io/openwaters/signalk/Parts.kt)). A font that is tabular by default needs neither.
- **Variable files.** Compose supports them on [Android 8 and up](https://developer.android.com/develop/ui/compose/text/fonts), and the app's minimum is API 26. Bundling two static instances (medium and semibold), as for Barlow, is likely the simpler and smaller choice.
- **Licenses.** Cutting instances or subsets changes the font. Under the license, a font with a Reserved Font Name (Source, Plex) must then be renamed.
- **Sizing code.** The web ([metrics.ts](../../../src/widgets/metrics.ts)), iOS ([WidgetBody.swift](../../../ios/SignalK/WidgetBody.swift)) and Android ([WidgetBody.kt](../../../android/app/src/main/kotlin/io/openwaters/signalk/pages/WidgetBody.kt)) each hardcode the font's character widths. A new font needs new numbers in all three. The digit advances are: Barlow 0.54 em, Roboto Condensed 0.50, Roboto Flex 0.56, Hanken 0.56, Inter 0.65.
- **A custom 1 is possible.** The license allows editing a glyph, so Inter could get a footless tabular 1. This is an inference. I did not try it, and it means keeping a patched font.

## What instrument makers use

- **B612** was drawn for [Airbus cockpit screens with ENAC and Intactile Design](https://github.com/polarsys/b612).
- **FAA.** [AC 25-11B](https://www.faa.gov/documentlibrary/media/advisory_circular/ac_25-11b.pdf), section 5.4.3, recommends sans serif fonts, naming Futura and Helvetica as examples, for displays viewed in extreme lighting.
- **Cars.** An [MIT AgeLab simulator study](https://pmc.ncbi.nlm.nih.gov/articles/PMC4267594/) found that men needed less glance time with a humanist face (Frutiger) than with a square grotesque (Eurostile). The effect for women was small or absent. It tested menu text, not large digits.
- **Tesla.** Third-party sources [report Universal Sans](https://www.wefonts.net/tesla-logo-history/), a paid font. Tesla does not say.
- **Raymarine.** A LightHouse 3 update [advertised new fonts for its gauges](https://www.boatsales.com.au/editorial/details/raymarine-releases-lighthouse-3-dartmouth-software-update-125192/) without naming them.
- **B&G.** A Nemesis update note mentions [larger digit sizes](https://www.bandg.com/news-and-education/news/bg-announces-major-software-update-for-nemesis-intelligent-displays/). It names no typeface.
- **Garmin.** I found nothing documented.

## How this was checked

Verified:

- Licenses, from each font's `OFL.txt` or folder in [google/fonts](https://github.com/google/fonts).
- Features, axes, tabular widths and width ratios, measured from the fonts. The files were read into memory and not saved.
- Shapes of the 1, 0, 6, 9 and 7, from rendered samples of the Google Fonts source files at semibold (bold for B612).
- Every stylesheet link in the specimen returns the named family, and the served semibold digits are tabular.
- Every font in the specimen loads in Chromium on a Mac.

Inferred:

- The ranking, "looks like Android", and how each shape reads.
- That medium and semibold static instances are the best way to ship a variable font.

Not verified:

- Nothing was viewed on a phone, including the specimen page.
- Nothing was judged in sun or at night. Thin parts, the minus sign and the period at small sizes need your eyes on a real screen.
- No candidate was built into the iOS or Android app.
- Optical size. The specimen shows Inter and Roboto Flex at their default (text) size. Their large-size cuts are tighter.
- The maker claims for Tesla, B&G and Raymarine rest on third-party or marketing pages. The B&G page refused a direct fetch, so its wording comes from a search result.
