# Personal website of Alexandre Abadie

Static site built with Jekyll 4. No Node packages: plain modern CSS, a script
that picks the language (`assets/js/language.js`), and three small JavaScript
modules for the circuit board on the home page:

- `assets/js/board.js` places the parts and routes the tracks
- `assets/js/swarm.js` moves the robots along the tracks and relays messages
- `assets/js/arena.js` draws everything and handles clicks

## Run it locally

    bundle install
    bundle exec jekyll serve --livereload

Then open http://localhost:4000.

## Update the content

| What              | Where                                              |
|-------------------|----------------------------------------------------|
| Projects          | `_data/en/work.yml`, `_data/fr/work.yml`           |
| Work experience   | `experience.yml` in both folders |
| Teaching          | `teaching.yml` in both folders, material in `work.yml` |
| Talks             | `talks.yml` in both folders, slides in `talks/`    |
| Publications      | `python3 scripts/update_publications.py` (from HAL) |
| Titles and labels | `_data/strings.yml` (both languages)               |
| Name and links    | `_config.yml`                                      |

The site is in English, with a French version under `/fr/`. It opens in the
language of the browser until the visitor picks one. Both versions use the same
templates, in `_includes/pages/`. When you add an entry in `_data/en/`, add its
translation at the same place in `_data/fr/`: the tests check that both match.

## Test

    bundle exec jekyll build
    python3 -m unittest discover -s tests
    node --test tests/*.test.mjs

## Deploy

`.github/workflows/pages.yml` builds, tests and deploys to GitHub Pages. In
the repository settings, set Pages > Source to "GitHub Actions".

The font is Bricolage Grotesque, under the SIL Open Font License
(`assets/fonts/LICENSE-bricolage.txt`).
