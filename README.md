# tokyotokyo.tech

Portfolio site with mini-apps, Roblox scripts, Telegram bots, other projects, and social links. The downloadable project source archives are in `public/downloads/`.

## Local build

Requires Node.js 22.13 or later.

```sh
npm ci --prefix base
npm run build
```

The static site is generated in `dist/gallery/`. GitHub Actions builds and deploys it to GitHub Pages on pushes to `main`; the `CNAME` file keeps the custom domain.
