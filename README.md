# cyzhou2.github.io

个人站点。根目录是首页（只有一句话），`/games/` 是游戏中心。

## 结构

| 路径 | 说明 |
| --- | --- |
| `index.html` | 首页，只有一句话 |
| `games/index.html` | 游戏中心，游戏卡片列表 |
| `assets/site.css` | 两个页面共用的样式（含深/浅色两套配色变量） |
| `assets/theme.js` | 配色切换：自动 / 黑 / 白，选择存在 localStorage |
| `assets/favicon.svg` | 站点图标 |
| `404.html` | 全站 404 页 |
| `bkb/`、`fenghuo/`、`cloud-ladder/` | 直接托管在本仓库的游戏 |

其余游戏各自在独立仓库，通过 GitHub Pages 部署在 `cyzhou2.github.io/<repo>/`，
游戏中心的卡片直接链接到这些地址。

## 加一个游戏

在 `games/index.html` 里复制一张 `<a class="card">`，改标题、简介、标签和链接即可；
封面图放在对应仓库，用根路径引用（例如 `/cloud-ladder/cover.jpg`）。

## 本地预览

```bash
python -m http.server 8123
# http://127.0.0.1:8123/
```
