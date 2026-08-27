# 向岸 · 22408 考研进度管理

这是一个纯 HTML、CSS、JavaScript 的本地静态网页，不需要安装依赖，也不需要后端数据库。

## 本地预览

最简单的方式：直接双击 `index.html`。

如果电脑已安装 Python，也可以在当前文件夹打开 PowerShell，运行：

```powershell
python -m http.server 4173
```

然后访问 `http://127.0.0.1:4173/`。

## 数据说明

- 进度、每日复盘、计划和每周复盘都保存在当前浏览器的 `localStorage`。
- 清理浏览器网站数据、更换浏览器或更换设备后，数据不会自动迁移。
- 页面底部的“导出全部数据”可以下载 JSON 备份。

## 文件

- `index.html`：页面结构
- `styles.css`：视觉与手机端适配
- `app.js`：交互和本地数据存储
- `og.png`：页面分享预览图
