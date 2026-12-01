# Refettorio Harlem website: design notes

Research for restyling the check-in app to match https://www.refettorioharlem.org.
Fetched 2026-12-01 with `curl` and headless Chromium from a cloud sandbox.

**Main limitation:** the sandbox's network blocks every Squarespace CDN. The site's
stylesheets (colors, button shapes, type sizes), its images and the logo were not
downloaded. This report only covers what is in the HTML itself. The things that are
still unknown are listed at the end, and so is the quickest way to fill them in.

## Files in this folder

| File | What it is |
|---|---|
| `home.html` | Home page `/` (HTTP 200) |
| `our-story.html` | `/our-story` (HTTP 200) |
| `donate.html` | `/donate` (HTTP 200). It contains a custom-coded holiday fundraiser block, see "Colors" |
| `screenshots/home-desktop-1440x900.png` | Home page at 1440×900, **unstyled** (CSS and images blocked) |
| `screenshots/home-iphone13.png` | Home page on an emulated iPhone 13, **unstyled** |

`/about` returns 404. The site's "About" pages are `/our-story`, `/our-team`,
`/our-impact` and `/about-1`.

## Platform

**Squarespace 7.1.** Evidence from `home.html`:

```html
<!-- This is Squarespace. --><!-- earthworm-calliope-xdne -->
```
```json
"templateId":"5c5a519771c10ba3470d8101","templateVersion":"7.1"
```
`"typekitId":""` means the site does not use Typekit (Adobe Fonts).

## Name, tagline, voice

- Site title: `"siteTitle":"Refettorio Harlem"`
- Page title: `<title>Refettorio Harlem Nourishing Planet and People</title>`. Use **"Nourishing Planet and People"** as the tagline.
- Meta description: `"Nourishing our community with sustainable food, inclusion, dignity and love."`
- Home hero (`<h1>`): "Welcome To Refettorio Harlem". Line under it: **"The Only Free Restaurant in NYC"**.
- Mission copy includes "creating a space for dignity, inspiration and nourishment".
- Massimo Bottura quote on the home page: "Welcome, we are here for you. The Refettorio is pure light, a gesture of hospitality…" The project belongs to Food for Soul.
- Operating partner (footer): "Free Food is an initiative of Unconditional Freedom" (a 501(c)(3)).
- Address in the footer: 37 W 119th St, New York, NY 10026 · hello@refettorioharlem.org
- Service days (home "Schedule" section):
  - Tuesday Fresh Pantry, doors open 2pm
  - Wednesday and Friday dinner, 5:15–6:45pm
  - Thursday family dinner, 5:15–6:45pm

  The check-in app could reuse these labels.
- Headings and buttons are often typed in ALL CAPS: `MISSION`, `VOLUNTEER`, `DONATE NOW`, `SIGN UP`, `GIVE NOW`, `ABOUT US`, `CALENDAR`. Others are in Title Case ("Schedule", "Volunteer"). The caps come from the typed text, so the site theme may or may not also apply `text-transform`; that can't be confirmed without the CSS.

## Fonts

**Montserrat**, served by Squarespace's own font host (not Google Fonts or Typekit).
It is the only font family that the site's font loader declares. It is inlined in
`home.html` and `our-story.html`:

```html
<style data-sqsp-font-ids="6a31384a691a2d058d1a191d">
/* latin */
@font-face {
  font-family: 'Montserrat';
  font-style: normal;
  font-weight: 700;
  font-display: swap;
  src: url('https://file.squarespace-cdn.com/content/v2/namespaces/fonts/libraries/sqsp/assets/…/latin.woff2') format('woff2');
```

The weights declared are 400 and 700, each in normal and italic. That points to
**Montserrat 400 for body text and Montserrat 700 for headings and buttons**. The site
uses no other family, so both headings and body are Montserrat. Letter-spacing and
font sizes are set in `site.css`, which was blocked, so they are unknown.

For the app, Montserrat is free on Google Fonts:
`https://fonts.googleapis.com/css2?family=Montserrat:ital,wght@0,400;0,700;1,400;1,700&display=swap`
(`fonts.googleapis.com` was reachable from this sandbox).

The `/donate` fundraiser block also loads **Cormorant Garamond** and **EB Garamond**
from Google Fonts. Those belong to that one campaign widget, not to the site theme.

## Colors

**The site's theme colors could not be read.** Squarespace 7.1 defines them as CSS
variables (`--white-hsl`, `--black-hsl`, `--accent-hsl`, `--darkAccent-hsl`,
`--lightAccent-hsl`) in `site.css`, which was blocked. In the browser the computed
`--white-hsl` came back empty and the body background was transparent.

What the HTML does show:

- **The palette has five named colors** (Squarespace's standard set): white, black, accent, darkAccent and lightAccent. Text color classes used across the three pages:
  - `sqsrte-text-color--darkAccent`: home 30, our-story 18, donate 17. **darkAccent is the main highlight color for text.**
  - `sqsrte-text-color--lightAccent`: home 4, our-story 10
  - `sqsrte-text-color--accent`: home 2, our-story 6
  - `sqsrte-text-color--white`: our-story 1
- **Section themes on the home page**, in order: `dark` (hero), `bright`, `white-bold` (Schedule), `white` (Impact stats), `white` (Volunteer / Give), `white-bold` (footer). So the site is **mostly light**, with a dark hero over a photo or video and one `bright` band in the accent color.
- One inline reference: `hsla(var(--darkAccent-hsl), …)`.
- **Holiday fundraiser block on `/donate` only (seasonal, not the core brand):**

  ```css
  #ffa{ --night:#0a0d2e; --panel:#10143c; --cream:#f5efe4; --muted:#b9b4c4; --dim:#8b88a3;
        --brass:#c9a46c; --brass2:#e2c48f; --red:#b80f23; --rose:#d6574f; --green:#00966a; --mint:#3fbf93; }
  #ffa .ann{background:#0e114b;color:#ece3d3; …}
  … background:linear-gradient(180deg,#d2ae75,#b48d55);color:#1a100c; …
  ```

  This is a navy and brass "holiday gala" palette. Don't treat it as the brand colors.

## Logo

The logo is an image, not text. Its alt text is "Refettorio Harlem". The og:image is
1500×606, a wide landscape, so it is most likely a **wordmark** (lettering), not a
square icon. It could not be downloaded, so this is unconfirmed.

- Desktop logo: `https://images.squarespace-cdn.com/content/v1/65563f942cd21e20ba0e805c/1700151246777-5KVT643HK2G2GCH3418Y/Refettorio+Harlem.png?format=1500w`
- Mobile logo: `https://images.squarespace-cdn.com/content/v1/65563f942cd21e20ba0e805c/1700151248306-RN8GXUSLOWV1H7RVV84P/Refettorio+Harlem.png?format=1500w`
- Social share image (1500×606): `https://static1.squarespace.com/static/65563f942cd21e20ba0e805c/t/65563fce2cd21e20ba0e907a/1675322612458/Refettorio+Harlem.png?format=1500w`
- Favicon: `https://images.squarespace-cdn.com/content/v1/65563f942cd21e20ba0e805c/1700151249888-05BGA4WTBI1644AIQU4F/favicon.ico?format=100w`

Logo settings from `tweakJSON`: `"header-logo-height":"42px"`, `"header-mobile-logo-max-height":"19px"`.
**Not downloaded**: `images.squarespace-cdn.com` is blocked.

## Layout and style

- **Light site.** Sections are mostly white or white-bold, with a dark hero and one bright accent band.
- **Buttons:** there are 9 `sqs-button-element--primary` and 2 `--secondary` on the home page. Labels are mostly uppercase. Their shape (rounded or square corners, filled or outlined) is set in `site.css`, which was blocked, so it is **unknown**.
- Spacing and layout settings from `tweakJSON`:
  - `"maxPageWidth":"1200px"`
  - `"pagePadding":"3vw"`
  - `"header-vert-padding":"2vw"`
  - `"mobile-header-vert-padding":"6vw"`
  - `"header-width":"Full"`
  - `"tweak-fixed-header":"false"`
  - `"tweak-transparent-header":"false"`
  - `"form-use-theme-colors":"true"`
  - Fade-in animations: `"tweak-global-animations-animation-type":"fade"`, `"…duration":"0.90s"`
- Navigation: Home · About us (Our Story, Our Team, Our Impact, Supporters & Partners) · Programs · Get Involved (Support US, Volunteer) · Chef's Lab · Holiday Fundraiser · CALENDAR · Contact. There is a store cart icon and an announcement bar: "Help us keep nourishing through the winter - Bid online at our Holiday Fundraiser or Make A Gift Today".
- **Lots of photography and video.** The home `<main>` has 49 `<img>` tags and about 43 mentions of `video`. The hero sits over a background image or video. There are impact stat tiles: "500,000 pounds", "50,000 meals distributed", "9,000 pantry guests", "80,000 sit down meals". The page ends with an Instagram feed ("FOLLOW OUR JOURNEY!").

## Blocked hosts

Connections to these hosts were refused by the sandbox proxy (HTTP 403). Allowing
them would let a re-run get the real colors, button styles and logo:

| Host | What it serves |
|---|---|
| `static1.squarespace.com` | `site.css` (theme colors and button styles), `static.css`, `custom.css`, og:image |
| `images.squarespace-cdn.com` | Logo, favicon, all photos |
| `file.squarespace-cdn.com` | Montserrat woff2 files |
| `assets.squarespace.com` | Squarespace JavaScript |
| `definitions.sqspcdn.com` | Component CSS and JS (buttons, images, video, social links) |
| `assets.funraise.io` | Donation widget (home and donate pages) |
| `use.typekit.net` | Tested and blocked, but the site doesn't use it (`typekitId:""`) |

Also referenced but not tested: `video.squarespace-cdn.com`, `givebutter.com`,
`media.givebuttercdn.com`, `wsrv.nl`. `fonts.googleapis.com` was reachable.

## Still unknown, and how to fill it in

1. **Exact hex values** for white, black, accent, darkAccent and lightAccent, and **button shape**. Fastest fix: open the site in a normal browser and run this in the DevTools console:

   ```js
   ['white','black','accent','darkAccent','lightAccent'].map(n => [n, getComputedStyle(document.documentElement).getPropertyValue('--' + n + '-hsl')])
   ```

   Then inspect one `.sqs-button-element--primary` for `border-radius`, `background`, `text-transform` and `letter-spacing`. Alternatively, allow `static1.squarespace.com` and re-fetch `site.css`.
2. **Logo file**: download it from the URL above in a normal browser, or allow `images.squarespace-cdn.com`.
3. **Real screenshots**: rerun with the hosts above allowed. The current screenshots show the page without any CSS.
