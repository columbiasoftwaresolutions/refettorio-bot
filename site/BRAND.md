# Refettorio Harlem: brand reference

Taken from the live site's stylesheet and logo files on 2026-12-01, for restyling the
check-in app. This follows `DESIGN-NOTES.md`, which only had the HTML to work from.

## Files

| File | What it is |
|---|---|
| `css/site.css` | The site's theme stylesheet (`static1.squarespace.com/static/versioned-site-css/…/1858/site.css?nocustom=true`, 1.29 MB). All colors and type settings below come from this file. |
| `css/static.css` | Squarespace's generic 7.1 framework CSS (`…/versioned-assets/…/static.css`, 489 KB). It is shared by all Squarespace sites, so it holds no brand values. |
| `brand/logo-desktop.png` | Header logo (desktop) |
| `brand/logo-mobile.png` | Header logo (mobile). It is the same file as desktop, byte for byte. |
| `brand/favicon.png` | Favicon. The site serves it as `favicon.ico`, but the file is a PNG, so it was renamed. |
| `brand/social-share.png` | og:image (social share card) |
| `screenshots/styled-home-desktop-1440x900.png` (+ `-viewport`) | Home page at 1440×900, full page and first screen |
| `screenshots/styled-home-iphone13.png` (+ `-viewport`) | Home page on an emulated iPhone 13 |

The site's `custom.css` URL returns a 404 page, so the site has **no custom CSS**. Every
style comes from the theme settings.

## The five theme colors

Squarespace calls its five palette slots "white", "black", "accent", "darkAccent" and
"lightAccent". The names don't match the colors on this site. The "white" slot holds a
**green** and the "black" slot holds a **navy**. This is the first rule in `site.css`:

```css
:root{--white-hsl:161.6,98.68%,29.8%;--sqsp-palette-lightest-color:hsla(161.6,98.68%,29.8%,1);
--lightAccent-hsl:355.14,86.07%,39.41%;--sqsp-palette-light-color:hsla(355.14,86.07%,39.41%,1);
--accent-hsl:0,0%,0%;--sqsp-palette-accent-color:hsla(0,0%,0%,1);
--darkAccent-hsl:0,0%,100%;--sqsp-palette-dark-color:hsla(0,0%,100%,1);
--black-hsl:237.05,68.54%,17.45%;--sqsp-palette-darkest-color:hsla(237.05,68.54%,17.45%,1);
--safeLightAccent-hsl:0,0%,100%;--safeDarkAccent-hsl:0,0%,0%;--safeInverseAccent-hsl:0,0%,100%;
--safeInverseLightAccent-hsl:0,0%,0%;--safeInverseDarkAccent-hsl:0,0%,100%}
```

| Slot | HSL | Hex | What it actually is | Where it shows up |
|---|---|---|---|---|
| `--white-hsl` | `161.6, 98.68%, 29.8%` | **`#019769`** | Green | Almost nowhere on the home page. It is the logo green (`#009769`). |
| `--black-hsl` | `237.05, 68.54%, 17.45%` | **`#0E114B`** | Dark navy | "Schedule" band and footer background; filled "ABOUT US", "SIGN UP" and "GIVE NOW" buttons |
| `--accent-hsl` | `0, 0%, 0%` | **`#000000`** | Black | Body text and large headings on white |
| `--darkAccent-hsl` | `0, 0%, 100%` | **`#FFFFFF`** | White | Page background; text on buttons |
| `--lightAccent-hsl` | `355.14, 86.07%, 39.41%` | **`#BB0E1C`** | Red | Announcement bar, DONATE / VOLUNTEER buttons, section headings ("MISSION", "Schedule", "VOLUNTEER") |

Chromium's computed colors match: red is `rgb(187, 14, 28)` and navy is `rgb(14, 17, 75)`.

The site's theme also uses a few one-off colors that are not in the palette. They appear
only in themes the home page doesn't use (dark-bold, black, black-bold), and in the "dark"
theme's secondary and tertiary buttons:
`#04595C` teal (`182.05,91.67%,18.82%`), `#0F350E` forest green, `#BD55B3` / `#811A75` magenta.
Treat them as leftovers, not brand colors.

### Logo colors (exact, from opaque pixels)

| Color | Hex | Share of logo pixels |
|---|---|---|
| Red | `#BD0C1D` | 41% |
| Green | `#009769` | 23% |
| Black | `#000000` / `#030304` | 35% |

The logo red is `#BD0C1D`. The site red is `#BB0E1C`, which is the same color to the eye.
The logo green is `#009769`. The site's "white" slot green is `#019769`, also the same.

## Section themes

Squarespace 7.1 has ten section themes. The `white` theme uses the `:root` defaults.
`site.css` assigns these palette slots:

| Theme | Background | Headings (XL/L/M/S) | Paragraph text | Primary button bg / text |
|---|---|---|---|---|
| **white** (`:root`) | darkAccent = white | accent black / black / **lightAccent red** / black | accent black (small text: red) | **black-slot navy `#0E114B`** / white |
| **white-bold** | **black-slot navy** | lightAccent red (all sizes) | black-slot navy | darkAccent white / white* |
| **bright** | darkAccent = white | accent black | black-slot navy | **lightAccent red `#BB0E1C`** / white |
| **dark** | **lightAccent red** | white | white | lightAccent red / white |
| light | white | black | black | white / white* |
| light-bold | red | white | white | black / white |

\* These "safeInverse" values resolve oddly on this palette. Use the computed values below.

Quoted from `site.css`. The full blocks are much longer; these lines are the ones that matter:

```css
:root{ --siteBackgroundColor:hsla(var(--darkAccent-hsl),1); --headingLargeColor:hsla(var(--accent-hsl),1);
  --headingMediumColor:hsla(var(--lightAccent-hsl),1); --paragraphMediumColor:hsla(var(--accent-hsl),1);
  --primaryButtonBackgroundColor:hsla(var(--black-hsl),1); --primaryButtonTextColor:hsla(var(--darkAccent-hsl),1); … }
[data-section-theme="white-bold"]{ --siteBackgroundColor:hsla(var(--black-hsl),1);
  --headingLargeColor:hsla(var(--lightAccent-hsl),1); --paragraphMediumColor:hsla(var(--black-hsl),1);
  --secondaryButtonBackgroundColor:hsla(var(--lightAccent-hsl),1); … }
[data-section-theme="bright"]{ --siteBackgroundColor:hsla(var(--darkAccent-hsl),1);
  --headingLargeColor:hsla(var(--accent-hsl),1); --paragraphMediumColor:hsla(var(--black-hsl),1);
  --primaryButtonBackgroundColor:hsla(var(--lightAccent-hsl),1); --primaryButtonTextColor:hsla(var(--darkAccent-hsl),1); … }
[data-section-theme="dark"]{ --siteBackgroundColor:hsla(var(--lightAccent-hsl),1);
  --headingLargeColor:hsla(var(--darkAccent-hsl),1); --paragraphMediumColor:hsla(var(--darkAccent-hsl),1);
  --primaryButtonBackgroundColor:hsla(var(--lightAccent-hsl),1); --primaryButtonTextColor:hsla(var(--darkAccent-hsl),1); … }
```

### What the home page actually renders (Chromium `getComputedStyle`, 1440×900)

| # | Section theme | Background | Heading | Text | Button |
|---|---|---|---|---|---|
| 1 | `bright` (hero, photo behind) | photo with dark overlay | H1 "Welcome To Refettorio Harlem", white over photo | white over photo | DONATE NOW / VOLUNTEER: red `#BB0E1C`, white text |
| 2 | (none → white) | `#FFFFFF` | H3 "MISSION", red | black | ABOUT US: navy `#0E114B`, white text |
| 3 | `white-bold` | navy `#0E114B` | H3 "Schedule": renders **white, bold** in the screenshot (inline formatting; the first nested element computed red) | white italic | Volunteer / DONATE (secondary): red, white text, small |
| 4 | `white` (impact numbers) | white | "OUR **IMPACT**" in red; four **navy cards** with photo, H2 "500,000 pounds" in white | white on navy | — |
| 5 | (none) quote | white | — | black | — |
| 6 | `white` | white | H3 "VOLUNTEER", red | red | SIGN UP / GIVE NOW: navy, white text |
| 8 | (none) | white | H3 "FOLLOW OUR JOURNEY!", red | black | — |
| 9 | `white-bold` (footer) | navy `#0E114B` | — | — | — |

Header: `data-section-theme="dark"`, transparent over white, with a red DONATE button.
Announcement bar: red `#BB0E1C` background.

**In short, the site is white with black text, red headings and red action buttons, and
uses navy for secondary buttons and the bands that hold the schedule and footer.** The
green appears only in the logo.

## Buttons

```css
--primary-button-font-font-family:"Montserrat"; --primary-button-font-font-weight:400;
--primary-button-font-font-size:1rem; --primary-button-font-letter-spacing:.02em;
--primary-button-font-line-height:1.2em; --primary-button-font-text-transform:none;
--primary-button-padding-top:1.2rem; --primary-button-padding-right:1.2rem;
--primary-button-padding-bottom:1.2rem; --primary-button-padding-left:1.2rem;
--primary-button-rounded-border-top-left-radius:7.2px; /* same for all 4 corners */
--primary-button-stroke:0px;
--secondary-button-padding-*: .8rem;  --secondary-button-rounded-border-*-radius:6.4px;
--tertiary-button-padding-*: .7rem;   --tertiary-button-rounded-border-*-radius:6.4px;
```

**Primary button style:**

| Property | Value |
|---|---|
| Background | `#BB0E1C` red in `bright`/`dark`/header; `#0E114B` navy in default `white` sections |
| Text color | `#FFFFFF` |
| Border radius | 7.2px in the theme variable. The rendered block buttons compute to **6.4px**, so use about 6–7px. They are slightly rounded, not pills. |
| Border | none (`stroke: 0px`), solid fill |
| Padding | `1.2rem` (19.2px) all sides; block buttons render as `0 19.2px` with a fixed height |
| Text transform | `none`. The ALL CAPS comes from the typed labels ("DONATE NOW", "SIGN UP"). |
| Letter spacing | `.02em` (0.32px at 16px) |
| Font weight | **400** (regular, not bold) |
| Font | Montserrat 1rem (16px); header button .9rem |

## Typography

```css
--heading-font-font-family:"Montserrat"; --heading-font-font-weight:400;
--heading-font-letter-spacing:0em; --heading-font-line-height:1.5em; --heading-font-text-transform:none;
--heading-1-size:4rem; --heading-2-size:2.8rem; --heading-3-size:2.2rem; --heading-4-size:1.2rem;
--body-font-font-family:"Montserrat"; --body-font-font-weight:400;
--body-font-letter-spacing:0em; --body-font-line-height:1.8em; --body-font-text-transform:none;
--large-text-size:1.4rem; --normal-text-size:1rem; --small-text-size:.9rem; /* base-font-size:16px */
```

| | Size | Weight | Letter-spacing | Transform | Line-height |
|---|---|---|---|---|---|
| H1 | 4rem (64px) | 400 | 0 | none | 1.5em (computed 84.5px) |
| H2 | 2.8rem (44.8px) | 400 | 0 | none | 1.5em |
| H3 | 2.2rem (35.2px) | 400 | 0 | none | 1.5em |
| H4 | 1.2rem (19.2px) | 400 | 0 | none | 1.5em |
| Body | 1rem (16px); large 1.4rem, small .9rem | 400 | 0 | none | **1.8em** |
| Buttons | 1rem | 400 | .02em | none | 1.2em |

These sizes are for desktop. Squarespace scales headings down on mobile. (The computed H2
above rendered at 25.6px because that block has its own size set.)

One correction to `DESIGN-NOTES.md`: the theme sets headings to Montserrat **400**, not 700.
The 700 face is used where editors bolded text inline (for example "Schedule" and "OUR **IMPACT**"
in the screenshot). The caps come from typed text, not from `text-transform`.

## Logo, favicon, share image

| File | Pixels | Transparent background? | Main colors |
|---|---|---|---|
| `logo-desktop.png` | 1826 × 738, RGBA | **Yes**. All 4 corners are alpha 0, and 61% of the image is transparent. | red `#BD0C1D`, black, green `#009769` |
| `logo-mobile.png` | 1826 × 738, RGBA | Yes (identical file, same md5 `ff529eab…`) | same |
| `favicon.png` (served as `favicon.ico`) | 675 × 675, RGBA | **Yes**. The round mark sits in a transparent square (30% transparent), content bbox 22–661 px. | red `#BD0C1C`, green `#009768`, black |
| `social-share.png` | 1500 × 606, 8-bit palette | Yes (60% transparent) | same as logo |

The logo has two parts. On the left is a round emblem: a red disc with a green inner
circle and a black four-petal knot over both. On the right is the wordmark: "Refettorio" in
heavy black sans and *"Harlem"* in black italic serif. The black text is invisible on navy
or red, so on a dark background use the emblem alone (`favicon.png`) or put the logo on a
white panel. The header displays it at `42px` tall on desktop and `19px` on mobile.

Note: Squarespace's CDN serves **WebP** under the `.png` name when the request allows it
(and for `?format=1500w`). These files were fetched with `Accept: image/png` and no
`format` parameter, so they are the original PNGs.

## Hosts still blocked during the screenshots

| Host | Failed requests | Effect |
|---|---|---|
| `file.squarespace-cdn.com` | 4 | **Montserrat font files.** The screenshots render in a fallback serif (Times), not Montserrat. Everything else is accurate. |
| `assets.squarespace.com` | 9 | Squarespace UI scripts and icons |
| `definitions.sqspcdn.com` | 21 | Squarespace block/component definitions |
| `assets.funraise.io` | 1 | Donation widget (Funraise) |

Photos, the logo and the stylesheet all loaded. Montserrat is on Google Fonts, so the app
does not need `file.squarespace-cdn.com`.

## Suggested app tokens

```css
:root{
  --rh-red:#BB0E1C;      /* primary action, headings, alerts bar */
  --rh-navy:#0E114B;     /* secondary action, dark bands, footer */
  --rh-green:#019769;    /* logo green: use sparingly (success / checked-in state) */
  --rh-black:#000000;    /* body text */
  --rh-white:#FFFFFF;    /* background */
  --rh-radius:6.4px;
  --rh-font:"Montserrat",system-ui,sans-serif; /* 400 everywhere, line-height 1.8 body */
}
.btn-primary{background:var(--rh-red);color:#fff;border:0;border-radius:var(--rh-radius);
  padding:1.2rem;font:400 1rem/1.2 var(--rh-font);letter-spacing:.02em;text-transform:uppercase;}
```

(`text-transform:uppercase` in the button above copies the site's habit of typing labels in
caps. The theme itself doesn't apply it.)
