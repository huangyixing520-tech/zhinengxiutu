# 批量智能修图

打开 `index.html`，或在当前目录运行：

```bash
python3 -m http.server 4173
```

然后访问 `http://127.0.0.1:4173`。

目前 `app.js` 中的 `editImage(source, prompt)` 使用浏览器 Canvas 模拟修图，便于完整演示上传、生成、原位预览和下载流程。接入 Nano 2 时，只需将这个函数替换为你的图片编辑接口，并返回生成图片的 URL 或 Data URL。
