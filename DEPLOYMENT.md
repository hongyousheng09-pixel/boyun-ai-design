# 博韵云创 · 文创 AI 设计平台部署与接入指南

本系统为 **React + TypeScript + Node.js (Express) + SQLite** 全栈架构，支持本地运行及公司服务器 / 宝塔 Linux 面板一键部署，数据持久化保存在本地 SQLite 数据库与文件目录，国内网络直连无延迟。

---

## 一、目录与数据持久化说明

- `server/index.mjs`：后端 Express 服务（含登录鉴权、SVG 验证码、RBAC 权限隔离、文件上传与 5 大 AI 引擎代理网关）
- `server/data/boyun.db`：SQLite 数据库（账号、专业小组、项目任务、版本快照、知识库资产、加密密钥库与 AI 调用日志）
- `server/data/.master.key`：自动生成的 AES-256-GCM 密钥主钥匙（生产环境建议改用环境变量 `BOYUN_MASTER_KEY`）
- `server/uploads/`：用户上传的文物原图、草图、参考图与 AI 实时生成/局部重绘落盘图片

---

## 二、本地开发启动

需要 Node.js **v22.5+**（当前已验证 Node v24，原生内置 `node:sqlite`，无需 C++ 编译依赖）。

```bash
cd boyun-ai-demo
npm install

# 终端 1：启动后端 SQLite + AI 网关（默认端口 3001）
npm run server

# 终端 2：启动前端开发服务（默认端口 5173，自动代理 /api 和 /uploads 到 3001）
npm run dev
```

---

## 三、公司服务器 / 宝塔 Linux 面板部署（单进程）

生产模式下，Node.js 后端会自动托管构建后的前端静态页面 + `/api` + `/uploads`，只需一个进程即可运行：

```bash
cd boyun-ai-demo
npm install
npm run build
# 可选：构建完成后如希望精简线上依赖体积，再执行：
# npm prune --omit=dev

# 建议通过环境变量设置主密钥与端口
export PORT=3001
export BOYUN_MASTER_KEY="替换为你的32位随机安全字符串"
npm start
```

在宝塔面板中：
1. 进入 **网站 → Node 项目 → 添加 Node 项目**，选择 `boyun-ai-demo` 目录；
2. 启动命令填写 `npm start`，端口填写 `3001`；
3. 绑定公司域名或配置 Nginx 反向代理到 `http://127.0.0.1:3001`（并将 `client_max_body_size` 设为 `30M` 以支持高清原图上传）。

---

## 四、初始账号与权限

首次启动会自动初始化示例数据与默认账号（密码均为 `123456`，登录后请在左下角修改密码）：

- **设计主管**：`zhang.zj@boyun.cn`（可管理全员项目、员工账号、专业小组与公司公共池 API Key）
- **设计师示例**：`lin.xw@boyun.cn`、`chen.sy@boyun.cn`、`zhou.m@boyun.cn`（仅查看本人项目，可绑定个人 Key 并自由切换公司优先 / 个人优先）

---

## 五、接入 5 大第三方 AI 引擎真实 Key

登录后进入 **「模型中心」**，点击任意引擎的 **「Key 与接口配置」**，填入正式凭证并点击 **「连通性测试」**：

1. **Liblib（线稿提取 / 融图 / 多视角 / 局部重绘）**：填入 `AccessKey`、`SecretKey` 与对应 ComfyUI `Workflow ID`（后端自动完成 HMAC-SHA1 签名）。
2. **即梦 / 豆包（火山方舟 Ark）**：填入火山方舟 `API Key` 及对应推理接入点模型 ID（如 `doubao-seedream-3-0-t2i-250415`）。
3. **ChatGPT（创意灵感 / 提示词优化 / 重绘）**：填入 OpenAI `sk-...` 或国内合规中转兼容接口的 Endpoint 与 Key。
4. **Roco-AI（饰品 3D 预演）**：填入 Roco-AI 接口地址与 Token。

> **安全机制**：所有公司池 Key 与设计师个人 Key 均通过 **AES-256-GCM 加密**存入 SQLite，前端仅接收脱敏掩码（如 `sk-p••••••••a9f2`），真实调用统一由服务端代发，密钥不落浏览器。未填入第三方 Key 前，系统仍可完整跑通业务流并自动落盘本地预演结果；填入任意引擎 Key 后即刻自动切换为真实云端推理。

---

## 六、数据备份与指定项目定向恢复

平台支持**网页端（设计主管 → 模型中心底部「数据备份与指定项目定向恢复」）**与**命令行脚本（可配置宝塔计划任务每日自动备份）**两种方式：

```bash
# 1. 创建全量备份（自动刷新 WAL、备份 boyun.db + uploads/ 并生成项目清单 manifest.json）
node server/scripts/backup-restore.mjs backup "每日定时备份"

# 2. 查看历史备份包及包含的项目列表
node server/scripts/backup-restore.mjs list

# 3. 从指定备份包中定向恢复单个项目（同时补回该项目的历史快照与缺失素材文件，不影响其他项目）
node server/scripts/backup-restore.mjs restore-project backup-20261228-120000 BY-2026-01
```

备份文件默认保存在 `server/data/backups/<backupId>/`，包含完整 SQLite 数据库、上传素材快照与 `manifest.json`。
