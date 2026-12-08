# The Stargate SG-1 Companion

A personal companion website for Stargate SG-1, built to study the series as you watch it, episode by episode.

Plan chosen by Phil on 7 December 2026: Plan 2, GitHub plus Vercel.

## Site behaviour

- Opens straight at S01E01, Children of the Gods. No Mission Board.
- Episodes in order, one by one, with Prev and Next navigation.
- White background, no spoiler blur.
- Study, learning, wiki, psychology, character and philosophy sections built in the Muse version are the content specification for this website version.

## Free stack

- Code and data: GitHub, free public repo, suggested name: stargate-sg1-companion
- Hosting: Vercel Hobby, free for personal, non commercial use, suggested address: stargate-sg1-companion.vercel.app
- Framework: Astro, free and open source
- Data: Files in this repo, no paid database needed to start

## Deploy steps

See DEPLOY.md in this folder for the exact step by step.

1. Create the GitHub repo and push this folder.
2. In Vercel, choose Add New Project and import the GitHub repo.
3. Framework preset: Astro. Build command: npm run build. Output: dist.
4. Deploy. Every push to GitHub after that deploys automatically.

## Adding an episode

Copy the template in src/content/episodes/_template.md, rename it to the episode code, for example s01e01.md, and fill in your own notes in your own words.

Fields: title, season, episode, code, airDate, watched, watchedDate, rating, planet, characters, races, technology, arc, summary, notes, studyQuestions, connections.

## Notes on content

Write summaries and notes in your own words. Do not copy episode guides, transcripts, or screenshots from other sites into the repo. Short verified quotes only, with attribution.
