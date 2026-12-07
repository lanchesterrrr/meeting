# 下次组会谁汇报

这是一个静态轮值表。A、B 两组各按自己的顺序轮值，每次组会各汇报一人。

## 部署到 GitHub Pages

1. 将解压后的 `index.html`、`.nojekyll` 和这份说明上传到 GitHub 仓库的 `main` 分支根目录。若已有同名 README，可保留仓库里的版本。
2. 打开仓库的 **Settings → Pages**，在 **Source** 选 **Deploy from a branch**。
3. 选择 `main` 和 `/(root)`，点击 **Save**。发布完成后，在同一页点击 **Visit site** 打开网址。

网页可以直接部署，无需安装依赖或运行构建命令。若在已有仓库中用 `docs` 文件夹发布，将 `index.html` 和 `.nojekyll` 放进 `docs`，发布目录改选 `/docs`。

[GitHub Pages 官方部署文档](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## 使用

- 汇报结束后，勾选实际汇报的人。请假者没被勾选时仍保留原顺位。
- 各组选出本轮顺序最靠前且尚未勾选的同学，显示在页面底部。某组四人都汇报后，该组自动进入下一轮。
- 勾错可点击「撤销上次修改」。进度保存在当前浏览器的站点数据中。GitHub Pages 上的版本会从第一轮开始，原本地 HTML 的记录不会迁移。不同设备或浏览器的进度各自保存。
- 名单写在 `index.html` 的 `roster` 变量里。公开发布的网站会公开显示名单。
