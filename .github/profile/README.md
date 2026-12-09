# Profile generation

The daily workflow renders the profile images and deploys the interactive calendar to GitHub Pages.

Run the local checks and page build:

```sh
npm ci
npm test
npm run build-page
```

Run these commands from this directory. The page build uses the committed contribution snapshot and writes to the ignored `.pages/` directory at the repository root.

The workflow fetches a fresh snapshot with its repository-scoped `GITHUB_TOKEN`. Do not replace it with a personal token that can read private repositories. The browser only downloads the generated JSON, never a token.

`npm run render` creates the two hero layouts. `npm run render-snake` creates the two snake palettes. The snake starts in an empty padding cell and follows a grid cycle. It grows once per consumed green cell and resets between rounds.

GitHub controls image loading in the README and strips its `loading` attribute. The linked page uses native lazy loading for the workflow diagram and loads three.js only after the visitor selects "Explore in 3D". Per-tool hover titles work on the individual README images, not inside the hero SVG loaded as an image.

GitHub Pages must use GitHub Actions as its build source. The optional metrics step still requires a `METRICS_TOKEN` secret. Its absence does not block the rest of the workflow.

## Asset sources

- Skill icons: [Skill Icons](https://skillicons.dev/), with its license in `assets/skillicons-LICENSE.txt`.
- SQL Server: [Devicon](https://github.com/devicons/devicon/tree/master/icons/microsoftsqlserver), with its license in `assets/devicon-LICENSE.txt` at the repository root.
- Badges: [Shields](https://shields.io/). OpenAI and xAI logos: [Lobe Icons](https://github.com/lobehub/lobe-icons), with its license in `assets/lobe-icons-LICENSE.txt`.
- Fonts: JetBrains Mono, with its license beside the font files.
- The page build copies three.js and its license from the installed package.
