# Ayutur’s homepage

数学教学随想、交互作品与几何小鱼生态。通过 GitHub Pages 发布。

- `index.html`：正式主页、导航、语言与主题切换。
- `style.css`：页面样式和标题浮层。
- `assets/ecosystem/`：鱼群模拟、绘制与全身捕食判定。
- `posts/`：文章。
- `_maintenance/`：维护记录、规则、验证与测试；不由主页加载。
- `_archive/`：本机旧主页与实验版本；由 Git 忽略，不上传。

在项目目录运行 `python3 -m http.server 8780 --bind 127.0.0.1`，然后打开 `http://127.0.0.1:8780/`。
本机也可双击“启动本地预览.command”。由于使用 ES 模块，请通过本地服务预览。

有 Node 环境时运行 `npm test`（无安装依赖，无构建步骤）。
本地替换不会自动提交或推送；上传前可在 GitHub Desktop 查看差异。

线上保留 `.nojekyll`，按静态文件发布；`_config.yml` 的排除配置仅在 Jekyll 模式生效。
本机历史归档和预览启动器由 Git 忽略，不会上传。
