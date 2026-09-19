# zdxying.github.io

个人主页（中/英双语）· 深色科技风 · 纯静态（HTML/CSS/JS，零框架零构建）

## 目录结构

```
zdxying.github.io/
├── index.html        # 中文版（Hero / 关于 / 项目 / 技能 / 页脚）
├── en/index.html     # 英文版（与中文版结构一致）
├── css/style.css     # 全部样式（深色主题 + 响应式）
└── js/script.js      # 打字机、滚动动画、GitHub API 动态数据（自动识别语言）
```

- 语言切换：导航栏 `EN` / `中文` 按钮互跳；上线后地址为 `https://zdxying.github.io`（中）与 `https://zdxying.github.io/en/`（英）
- FreeLB 为「重点项目」大卡片，含 4 个技术亮点（全链路架构 / 通用并行框架 / 零开销可扩展 / 性能工程）
- 其余仓库卡片由 GitHub REST API 实时拉取（无需密钥，自动排除 FreeLB 避免重复），失败时显示占位提示

## 部署到 GitHub Pages（免费）

### 方式一：网页上传（最简单）

1. 登录 GitHub，新建仓库，仓库名必须填 **`zdxying.github.io`**
2. 在新仓库页面点 **"uploading an existing file"**，把 `index.html`、`css/`、`js/`、`en/` 全部拖进去
3. 点 **Commit changes**
4. 等 1-2 分钟，访问 **https://zdxying.github.io**（中文）/ **https://zdxying.github.io/en/**（英文）

### 方式二：git 命令行

```bash
cd zdxying.github.io
git remote add origin https://github.com/zdxying/zdxying.github.io.git
git branch -M main
git push -u origin main
```

（本目录已初始化 git，只需添加 remote 后 push）

## 日常维护

- 修改文案：中文在 `index.html`，英文在 `en/index.html`（如"关于我"段落、FreeLB 亮点描述）
- 修改后提交推送，GitHub Pages 自动重新发布，约 1 分钟生效

## 备注

- `github.io` 在国内访问速度可能不稳定，如需优化可后续绑定自定义域名或迁移 Vercel / Cloudflare Pages（均免费）
