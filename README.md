# ds-balance-widget

一个 DeepSeek Harness（DSH）网页插件：在 DSH 网页右下角显示 DeepSeek 账户余额的半透明悬浮窗。

## 功能
- 右下角半透明卡片，主体**点击穿透**、不挡你操作
- 显示：**余额 / 今日已用 / 充值·赠送 / 更新时间**
- **自动每 1 分钟刷新**
- 右上角 **`↻`** 主动刷新（点一下立即重新联网拉最新余额）
- **随 DSH 启动自动常驻**（正式 bundle 插件，host 半跑在 DSH Server 进程里自己联网）

## 安装

```sh
dsh plugin --profile web add github:wxg1116-rgb/ds-balance-widget
```

装完重启 DSH，右下角即出现悬浮窗。

## 配置

需要配置 `DEEPSEEK_API_KEY` 环境变量（DeepSeek 账户的 API Key）。

```sh
setx DEEPSEEK_API_KEY "sk-xxxx"
```

## License

MIT
