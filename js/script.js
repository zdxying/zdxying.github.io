/* ============ zdxying.github.io ============ */

/* ---------- 语言检测（<html lang>） ---------- */
const LANG = (document.documentElement.lang || 'zh').toLowerCase().startsWith('zh') ? 'zh' : 'en';
const I18N = {
  zh: { updated: '更新于 ', totalStars: '累计 Stars', empty: '更多项目开发中，敬请期待。' },
  en: { updated: 'Updated ', totalStars: 'Total Stars', empty: 'More projects in the works — stay tuned.' }
}[LANG];

/* ---------- 打字机效果 ---------- */
(function typewriter() {
  const el = document.getElementById('typewriter');
  if (!el) return;
  const phrases = LANG === 'zh' ? [
    '计算力学 / CFD',
    '高性能计算 · HPC',
    'C++ · CUDA · MPI · OpenMP',
    '通用 LBM 求解器 FreeLB'
  ] : [
    'Computational Mechanics / CFD',
    'High-Performance Computing',
    'C++ · CUDA · MPI · OpenMP',
    'General-purpose LBM solver: FreeLB'
  ];
  let pi = 0, ci = 0, deleting = false;

  function tick() {
    const text = phrases[pi];
    ci += deleting ? -1 : 1;
    el.textContent = text.slice(0, ci);
    let delay = deleting ? 45 : 110;
    if (!deleting && ci === text.length) { delay = 1800; deleting = true; }
    else if (deleting && ci === 0) { deleting = false; pi = (pi + 1) % phrases.length; delay = 350; }
    setTimeout(tick, delay);
  }
  tick();
})();

/* ---------- 导航滚动态 ---------- */
(function navScroll() {
  const nav = document.getElementById('nav');
  if (!nav) return;
  window.addEventListener('scroll', () => {
    nav.classList.toggle('scrolled', window.scrollY > 10);
  }, { passive: true });
})();

/* ---------- Demo 加载失败兜底提示 ---------- */
(function demoFallback() {
  function check() {
    const section = document.getElementById('demo');
    if (!section || section.children.length > 0) return;
    const isFile = window.location.protocol === 'file:';
    const title = LANG === 'zh' ? '// 在线演示' : '// Live demo';
    const body = LANG === 'zh'
      ? (isFile
        ? '在线演示未能加载：你正在通过 <code>file://</code> 直接打开页面，浏览器会拦截 ES module 与 WebAssembly。请在站点目录下运行 <code>python3 -m http.server 8000</code>，然后访问 <code>http://localhost:8000/</code>。'
        : '在线演示未能加载，请检查浏览器控制台中的错误信息。')
      : (isFile
        ? 'The live demo failed to load: the page is opened via <code>file://</code>, where browsers block ES modules and WebAssembly. Run <code>python3 -m http.server 8000</code> in this folder and open <code>http://localhost:8000/</code>.'
        : 'The live demo failed to load. Check the browser console for details.');
    section.innerHTML =
      '<div class="section-inner">' +
        '<h2 class="section-title">' + title + '</h2>' +
        '<div class="projects-empty">' + body + '</div>' +
      '</div>';
  }
  if (document.readyState === 'complete') check();
  else window.addEventListener('load', check);
})();

/* ---------- 滚动淡入 ---------- */
(function revealOnScroll() {
  const items = document.querySelectorAll('.reveal');
  if (!('IntersectionObserver' in window)) {
    items.forEach(el => el.classList.add('visible'));
    return;
  }
  const io = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('visible');
        io.unobserve(entry.target);
      }
    });
  }, { threshold: 0.12 });
  items.forEach(el => io.observe(el));
})();

/* ---------- 架构图点击放大 ---------- */
(function lightbox() {
  const imgs = document.querySelectorAll('.arch-item img');
  if (!imgs.length) return;

  const overlay = document.createElement('div');
  overlay.className = 'lightbox';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-label', 'Enlarged diagram');
  const big = document.createElement('img');
  big.alt = '';
  overlay.appendChild(big);
  document.body.appendChild(overlay);

  imgs.forEach(img => {
    img.addEventListener('click', () => {
      big.src = img.src;
      big.alt = img.alt;
      overlay.classList.add('open');
    });
  });
  overlay.addEventListener('click', () => overlay.classList.remove('open'));
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') overlay.classList.remove('open');
  });
})();

/* ---------- GitHub 数据动态加载 ---------- */
(function githubData() {
  const USER = 'zdxying';
  const GITHUB_API = 'https://api.github.com';

  const langColors = {
    'C++': '#f34b7d', 'C': '#555555', 'Python': '#3572A5',
    'CMake': '#DA3434', 'Shell': '#89e051', 'HTML': '#e34c26',
    'CSS': '#563d7c', 'JavaScript': '#f1e05a', 'TypeScript': '#3178c6',
    'Fortran': '#4d41b1', 'MATLAB': '#e16737', 'Jupyter Notebook': '#DA5B0B'
  };

  function esc(str) {
    const d = document.createElement('div');
    d.textContent = str == null ? '' : String(str);
    return d.innerHTML;
  }

  function cardHTML(repo) {
    const lang = repo.language || 'Code';
    const color = langColors[lang] || '#8b949e';
    const topics = (repo.topics || []).slice(0, 4)
      .map(t => '<span class="topic">' + esc(t) + '</span>').join('');
    const stars = repo.stargazers_count > 0 ? '★ ' + repo.stargazers_count : '';
    const updated = new Date(repo.updated_at).toISOString().slice(0, 10);
    return (
      '<article class="project-card reveal visible">' +
        '<div class="project-head">' +
          '<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M2 2.5A2.5 2.5 0 0 1 4.5 0h8.75a.75.75 0 0 1 .75.75v12.5a.75.75 0 0 1-.75.75h-2.5a.75.75 0 0 1 0-1.5h1.75v-2h-8a1 1 0 0 0-.714 1.7.75.75 0 1 1-1.072 1.05A2.495 2.495 0 0 1 2 11.5Zm10.5-1h-8a1 1 0 0 0-1 1v6.708A2.486 2.486 0 0 1 4.5 9h8ZM5 12.25a.25.25 0 0 1 .25-.25h3.5a.25.25 0 0 1 .25.25v3.25a.25.25 0 0 1-.4.2l-1.45-1.087a.249.249 0 0 0-.3 0L5.4 15.7a.25.25 0 0 1-.4-.2Z"/></svg>' +
          '<h3>' + esc(repo.name) + '</h3>' +
        '</div>' +
        '<p class="project-desc">' + esc(repo.description || '') + '</p>' +
        (topics ? '<div class="project-topics">' + topics + '</div>' : '') +
        '<div class="project-meta">' +
          '<span class="lang"><span class="lang-dot" style="background:' + color + '"></span>' + esc(lang) + '</span>' +
          (stars ? '<span class="meta-item">' + stars + '</span>' : '') +
          '<span class="meta-item">' + I18N.updated + updated + '</span>' +
        '</div>' +
        '<a class="project-link" href="' + repo.html_url + '" target="_blank" rel="noopener">' + (LANG === 'zh' ? '前往仓库 →' : 'Visit repository →') + '</a>' +
      '</article>'
    );
  }

  function renderRepos(repos) {
    const grid = document.getElementById('projects-grid');
    if (!grid || !Array.isArray(repos)) return;
    /* FreeLB / cse 已有独立展示卡片；站点自身仓库（用户名.github.io）不是项目，均排除 */
    const list = repos
      .filter(r => r.name !== 'FreeLB' && r.name !== 'cse' && r.name !== USER + '.github.io' && !r.fork && !r.archived)
      .sort((a, b) => b.stargazers_count - a.stargazers_count || new Date(b.pushed_at) - new Date(a.pushed_at));
    if (!list.length) return;
    grid.innerHTML = list.map(cardHTML).join('');
  }

  /* 重点卡片（FreeLB / cse）的 stars 与 license 自动同步；文案仍由页面静态控制 */
  function syncFeaturedMeta(repos) {
    const byName = {};
    repos.forEach(r => { byName[r.name] = r; });
    document.querySelectorAll('[data-repo][data-field]').forEach(el => {
      const repo = byName[el.getAttribute('data-repo')];
      if (!repo) return;
      const field = el.getAttribute('data-field');
      if (field === 'stars') {
        const n = repo.stargazers_count || 0;
        el.textContent = '★ ' + n;
        el.hidden = n <= 0;
      } else if (field === 'license') {
        const spdx = repo.license && repo.license.spdx_id;
        const valid = spdx && spdx !== 'NOASSERTION';
        if (valid) el.textContent = spdx;
        el.hidden = !valid;
      }
    });
  }

  async function load() {
    try {
      const [userRes, reposRes] = await Promise.all([
        fetch(GITHUB_API + '/users/' + USER),
        fetch(GITHUB_API + '/users/' + USER + '/repos?sort=pushed&per_page=12')
      ]);
      if (!userRes.ok || !reposRes.ok) return;
      const user = await userRes.json();
      const repos = await reposRes.json();

      const reposStat = document.getElementById('stat-repos');
      if (reposStat && typeof user.public_repos === 'number') {
        reposStat.textContent = user.public_repos;
      }
      const starTotal = repos.reduce((sum, r) => sum + (r.stargazers_count || 0), 0);
      const starsStat = document.getElementById('stat-stars');
      if (starsStat && starTotal > 0) {
        starsStat.textContent = starTotal;
        starsStat.parentElement.querySelector('.stat-label').textContent = I18N.totalStars;
      }
      renderRepos(repos);
      syncFeaturedMeta(repos);
    } catch (e) {
      /* 静默失败：FreeLB 重点卡片为静态内容不受影响；动态区保留占位提示 */
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', load);
  } else {
    load();
  }
})();
