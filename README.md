# 批量智能修图

打开 `index.html`，或在当前目录运行：

```bash
python3 -m http.server 4173
```

然后访问 `http://127.0.0.1:4173`。

目前 `app.js` 中的 `editImage(source, prompt, reference)` 使用浏览器 Canvas 模拟修图，便于完整演示上传、生成、原位预览和下载流程。接入 Nano 2 时，只需将这个函数替换为你的图片编辑接口，并返回生成图片的 URL 或 Data URL。

「统一人物」模式会把多张场景图作为 `source`，把共享的第 11 张参考模特作为 `reference`。默认提示词要求模型只参考人物身份，保留场景图的服装、姿势、构图、背景与光线。

用户可以通过页面右上角的「API 设置」填写自己的 OpenAI 兼容图片编辑接口、API Key 和模型名称。API Key 仅保存在当前标签页的 `sessionStorage`，不会写入项目文件或提交到 GitHub。接口需支持浏览器 CORS，并接收 `model`、`prompt` 和一个或多个 `image` 表单字段。
