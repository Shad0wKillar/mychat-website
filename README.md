# MyChat website

The public site of MyChat: the page that explains it at `/`, and the page that hands out the installers
at `/download/`. It is plain HTML, CSS and JavaScript with no packages to install.

## Put it online

1. Set `releases` in [site.config.json](site.config.json) to the GitHub repository that publishes the
   installers, for example `"someone/mychat-releases"`. That repository must be public, or nobody can
   download from it. While this is empty, the site says the first version isn’t published yet and its
   download buttons are off.
2. Push this folder to its own GitHub repository.
3. In Vercel, choose **Add New > Project**, pick the repository and press **Deploy**. The settings are
   already in [vercel.json](vercel.json).

The site’s address appears in the one-line installers. It is the project’s production domain on Vercel. To
use another one, set `url` in `site.config.json`, for example `"https://example.com"`. It must start with
https, because people run what that address sends.

## Try it

Needs Node 20.11 or newer.

```sh
npm run preview                                          # builds, then http://localhost:3000
MYCHAT_RELEASES=someone/mychat-releases npm run preview  # the same with the downloads on
npm test
```

The preview sends the same headers as Vercel, so anything the security policy blocks fails here too.

## Where things are

```
src/
  pages/            one folder per page
    home/           /            one file per section
    download/       /download/   one file per system, plus the questions
      parts/        pieces the three guides share
    404/            shown for a wrong address
  installers/       install.sh, install.ps1 and the list of release files
  layout/           the frame around every page: head, header, footer
  styles/           tokens (colours, type), base, components; joined into one file
  scripts/          tabs and copy buttons, used by several pages
  icons/            drawings placed inside pages
  assets/           font, logo and share image, copied as they are
build.mjs           turns src/ into dist/
preview.mjs         serves dist/ on this computer
test/               checks of the pages, the links and the installers
```

## Change it

**A text or a step.** Edit the file named after the section or the system, for example
`src/pages/download/mac.html`. A step is one `<li>` with its words and a drawing.

**A new page.** Add a folder to `src/pages` with an `index.html` and a `page.json`:

```json
{ "title": "Changes", "description": "What is new in MyChat.", "output": "changes/index.html" }
```

The build puts it in the shared frame. If the folder has a `page.css`, `page.js` or `early.js`, the page
loads it. `early.js` runs before anything is drawn. Then add the page to `pages` in `test/site.test.mjs` and,
if you want, to `src/layout/header.html`.

**A new system in the download page.** Add its file next to `windows.html`, include it in `index.html`, add
its tab, and add its name to both `early.js` files and to the top of `page.css` in `download`.

**A new installer file.** Add its name to `src/installers/release-files.json` and to `test/build.js`.

Pages can use these tags. An unknown one stops the build.

| Tag | Becomes |
| --- | --- |
| `{{> icons/git.svg}}` | That file from `src` |
| `{{SITE}}` | The site’s address |
| `{{file:MyChat-win-x64.exe}}` | The link to that release file, or a switched-off link before the first release |
| `{{#published}}…{{/published}}`, `{{#unpublished}}…{{/unpublished}}` | The part, only in that state |
| `{{current:download}}` | Marks a menu link as the current page |

Yellow means “press this” everywhere on the site, so don’t use it for anything else. Inline styles and
scripts are blocked by the security policy; put them in files.

`src/assets/images/share.png` is what chat apps show for a shared link. It is a 1200 × 630 picture of the
top of the home page, so replace it when that headline changes.

## How it works with the app

The app’s code is private and this repository never needs it. The app’s packaging publishes the installers
and `SHA256SUMS` as a release in the public repository named by `releases`, and the site links to its
newest release. The file names have no version, so a new release needs no change here. They must match
`src/installers/release-files.json` exactly.

The one-line installers are `/install.sh` for Linux and Mac and `/install.ps1` for Windows. Each picks the
file for the computer and checks it against `SHA256SUMS` before installing.

## Links to share

`/download/` picks the visitor’s system. `/download/#windows`, `/download/#mac` and `/download/#linux` open
one guide. The older `/#windows`, `/#mac` and `/#linux` lead to the same place.

The font is Atkinson Hyperlegible Next, under the
[SIL Open Font License](src/assets/fonts/LICENSE.txt).
