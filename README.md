# Personal website of Alexandre Abadie

Static site built with Jekyll 4. No Node packages: plain modern CSS and three
small JavaScript modules for the circuit board on the home page:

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
| Projects          | `_data/work.yml`                                   |
| Work experience   | `_data/experience.yml` (section hidden while empty) |
| Teaching          | `_data/teaching.yml`, material in `_data/work.yml`  |
| Talks             | `_data/talks.yml`, slides in `talks/`              |
| Publications      | `python3 scripts/update_publications.py` (from HAL) |
| Name and links    | `_config.yml`                                      |

## Test

    bundle exec jekyll build
    python3 -m unittest discover -s tests
    node --test tests/swarm.test.mjs

## Deploy

`.github/workflows/pages.yml` builds, tests and deploys to GitHub Pages. In
the repository settings, set Pages > Source to "GitHub Actions".

The font is Bricolage Grotesque, under the SIL Open Font License
(`assets/fonts/LICENSE-bricolage.txt`).
