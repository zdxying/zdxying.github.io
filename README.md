# zdxying.github.io

Personal homepage (English by default, 中文 at `/zh/`) · dark tech style · pure static (HTML/CSS/JS, no framework, no build)

个人主页（默认英文，中文版在 `/zh/`）· 深色科技风 · 纯静态（HTML/CSS/JS，零框架零构建）

## Structure

```
zdxying.github.io/
├── index.html        # English (default, served at /)
├── zh/index.html     # 中文版（/zh/）
├── css/style.css     # styles (dark theme + responsive)
└── js/script.js      # typewriter, scroll animations, GitHub API data (lang-aware)
```

- Language switch via the `EN` / `中文` buttons in the nav; URLs: `https://zdxying.github.io` (EN) · `https://zdxying.github.io/zh/` (中文)
- FreeLB is a featured card with 4 technical highlights: end-to-end pipeline / general parallel framework / zero-overhead extensibility / performance engineering
- Other repo cards are fetched live from the GitHub REST API (no key needed; FreeLB excluded to avoid duplication), with a placeholder on failure

## Deploy to GitHub Pages (free)

### Option A: web upload (simplest)

1. Create a new repo named exactly **`zdxying.github.io`**
2. Click **"uploading an existing file"** and drag in `index.html`, `css/`, `js/`, `zh/`
3. Commit — after 1-2 minutes the site is live at **https://zdxying.github.io** (中文: `/zh/`)

### Option B: git

```bash
cd zdxying.github.io
git remote add origin https://github.com/zdxying/zdxying.github.io.git
git branch -M main
git push -u origin main
```

(The repo is already initialized locally — just add the remote and push.)

## Maintenance

- Edit copy in `index.html` (EN) / `zh/index.html` (中文); push to redeploy automatically (~1 min)
- Note: `github.io` can be slow from mainland China — consider a custom domain or Vercel / Cloudflare Pages (both free) if needed
