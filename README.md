# zdxying.github.io

个人主页 · 深色科技风 · 纯静态（HTML/CSS/JS，零框架零构建）

## 目录结构

```
zdxying.github.io/
├── index.html        # 页面结构（Hero / 关于 / 项目 / 技能 / 页脚）
├── css/style.css     # 全部样式（深色主题 + 响应式）
└── js/script.js      # 打字机、滚动动画、GitHub API 动态数据
```

## 部署到 GitHub Pages（免费）

### 方式一：网页上传（最简单）

1. 登录 GitHub，新建仓库，仓库名必须填 **`zdxying.github.io`**
2. 在新仓库页面点 **"uploading an existing file"**，把本目录下的 `index.html`、`css/`、`js/` 拖进去
3. 点 **Commit changes**
4. 等 1-2 分钟，访问 **https://zdxying.github.io** 即可上线

### 方式二：git 命令行

```bash
cd zdxying.github.io
git remote add origin https://github.com/zdxying/zdxying.github.io.git
git branch -M main
git push -u origin main
```

（本目录已初始化 git 并完成首次提交，只需添加 remote 后 push）

## 日常维护

修改 `index.html` 中的文案（如"关于我"段落）后提交推送，GitHub Pages 会自动重新发布，约 1 分钟生效。

## 备注

- 项目卡片通过 GitHub REST API 实时拉取（无需密钥）；API 失败时自动展示页面内预置的静态 FreeLB 卡片
- 技能栈、自我介绍等文案可在 `index.html` 中直接修改
- `github.io` 在国内访问速度可能不稳定，如需优化可后续绑定自定义域名或迁移 Vercel / Cloudflare Pages（均免费）
