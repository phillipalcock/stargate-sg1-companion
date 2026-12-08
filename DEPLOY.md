# Deploy: The Stargate SG-1 Companion to GitHub and Vercel

## Status, 7 December 2026

The data move is done. The full catalogue, library and study data were exported from the Muse version and converted into this repo: 213 episode files in src/content/episodes/, 370 library files in src/content/library/, the Astro page templates (home opens at S01E01, episode pages with Prev and Next, Episodes, Library, Study Room, Timeline), and the raw export kept at data/stargate-sg1-companion-export.json. The site builds cleanly with npm run build (589 pages). Markdown downloads are built in: scripts/generate-downloads.mjs runs as the first step of every build and writes a free study sheet for every episode plus one pack per season into public/downloads/, every episode page carries a download button, and a Downloads page sits in the nav. The folder is a git repo with everything committed, ready to push. What remains is Step 1 and Step 2 below, which need Phil signed in: create the GitHub repo, push, and import into Vercel.

## Names

- GitHub repo: phillipalcock/stargate-sg1-companion (to be created, needs Phil signed in to GitHub)
- Vercel project: stargate-sg1-companion
- Expected free address: https://stargate-sg1-companion.vercel.app (availability is confirmed only at Vercel project creation)

## Step 1, GitHub

1. Sign in to GitHub as phillipalcock.
2. Create a new public repository named stargate-sg1-companion. Do not add a README, it is already in this folder.
3. Push this folder to that repository, main branch.

## Step 2, Vercel

1. Sign in to Vercel with GitHub.
2. Add New, Project, and import phillipalcock/stargate-sg1-companion.
3. Framework preset: Astro.
4. Build command: npm run build
5. Output directory: dist
6. Deploy.

## Step 3, Verify

1. Open the vercel.app address.
2. Check the site opens at S01E01, Children of the Gods, on a white background, with no blur.
3. Click Next episode and check S01E02, The Enemy Within, loads.
4. Check Episodes, Library, Study Room and Timeline pages load.
5. Make one small change, push to GitHub, and check Vercel redeploys automatically.

## Data move from the Muse version

The Muse version holds 213 episodes and 355 library entries in its own database. Before the Vercel version can replace it, that data must be exported from the Muse version (Study Room export, plus the episode and library data) and converted into the files under src/content/ in this repo. Do not delete the Muse version until the Vercel version has been checked episode by episode against it.
