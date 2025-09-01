# SystemD Web UI

一个现代化的 SystemD 服务管理 Web 界面，提供直观的图形化界面来管理 Linux 系统服务。

![SystemD Web UI](https://img.shields.io/badge/SystemD-Web%20UI-blue)
![Node.js](https://img.shields.io/badge/Node.js-v12%2B-green)
![License](https://img.shields.io/badge/License-MIT-yellow)

## 🌟 特性

### 核心功能
- **服务管理**: 启动、停止、重启、启用、禁用系统服务
- **实时监控**: WebSocket 实时更新服务状态
- **日志查看**: 可配置行数的服务日志查看
- **配置编辑**: 在线编辑服务配置文件，自动备份
- **服务创建**: 通过 Web 界面创建新的系统服务
- **批量操作**: 支持搜索、分页、批量管理

### 用户体验
- **现代化 UI**: 采用现代设计语言，支持暗色主题
- **响应式设计**: 完美适配桌面、平板、手机
- **快捷操作**: 表格内直接操作，无需额外弹窗
- **智能反馈**: 加载状态、操作确认、错误提示
- **URL 集成**: 支持通过 URL 参数直接执行操作

### 技术特性
- **轻量级**: 仅 2000 行代码，3 个核心依赖
- **高性能**: 智能缓存，优化 systemctl 调用
- **安全可靠**: 文件备份、权限验证、输入校验
- **易扩展**: 模块化架构，清晰的代码结构

## 📸 界面预览

### 主界面
- 服务列表与状态概览
- 实时搜索与分页导航
- 快捷操作按钮

### 服务详情
- 详细状态信息
- 实时日志查看
- 配置文件编辑

### 暗色主题
- 完整的暗色主题支持
- 自适应系统主题设置

## 🚀 快速开始

### 系统要求
- **操作系统**: Linux (支持 systemd)
- **Node.js**: v12.0.0 或更高版本
- **权限**: 需要管理系统服务的权限

### 安装步骤

1. **克隆项目**
```bash
git clone <repository-url>
cd systemd-webui
```

2. **安装依赖**
```bash
npm install
```

3. **启动服务**
```bash
# 开发模式
npm run dev

# 生产模式
npm start
```

4. **访问界面**
打开浏览器访问: `http://localhost:4567`

## 📖 使用指南

### 基本操作

#### 服务管理
- **查看服务**: 浏览服务列表，查看实时状态
- **启动服务**: 点击绿色"启动"按钮
- **停止服务**: 点击红色"停止"按钮
- **重启服务**: 点击黄色"重启"按钮
- **查看详情**: 点击服务名称查看详细信息

#### 搜索与导航
- **搜索服务**: 在搜索框输入服务名称或描述
- **分页浏览**: 使用分页按钮浏览大量服务
- **快速跳转**: 首页/末页按钮快速导航

#### 日志查看
1. 点击服务详情
2. 选择日志行数 (50/100/200/500)
3. 自动加载最新日志
4. 使用刷新按钮获取实时日志

#### 配置管理
1. 在服务详情页点击"编辑配置"
2. 在线编辑配置文件
3. 自动创建备份文件
4. 保存后自动重载配置

#### 创建服务
1. 点击顶部"创建服务"按钮
2. 输入服务名称
3. 选择输入方式:
   - **文本输入**: 直接编辑配置内容
   - **文件上传**: 上传 .service 文件
4. 点击"创建服务"完成

### 高级功能

#### URL 参数控制
支持通过 URL 参数直接执行服务操作:

```bash
# 重启 nginx 服务
http://localhost:4567/?cmd=restart&service=nginx

# 启动 apache2 服务
http://localhost:4567/?cmd=start&service=apache2

# 停止 mysql 服务
http://localhost:4567/?cmd=stop&service=mysql

# 启用 docker 服务
http://localhost:4567/?cmd=enable&service=docker

# 禁用 ssh 服务
http://localhost:4567/?cmd=disable&service=ssh
```

支持的操作: `start`, `stop`, `restart`, `enable`, `disable`

#### 实时更新
- WebSocket 连接提供实时状态更新
- 自动刷新服务列表 (每 5 秒)
- 操作后立即更新相关服务状态

#### 智能缓存
- 2 秒缓存减少系统调用
- 操作后自动清除缓存
- 平衡性能与数据一致性

## 🔧 配置说明

### 服务器配置
编辑 `server.js` 中的配置常量:

```javascript
const CONFIG = {
    PORT: 4567,                    // 服务端口
    WEBSOCKET_INTERVAL: 5000,      // WebSocket 更新间隔 (毫秒)
    USER_SERVICE_PATH: '/etc/systemd/system/',  // 用户服务路径
    VALID_ACTIONS: ['start', 'stop', 'restart', 'enable', 'disable'],
    CACHE_DURATION: 5000           // 缓存持续时间 (毫秒)
};
```

### 主题自定义
编辑 `public/style.css` 中的 CSS 变量:

```css
:root {
    --primary-color: #6366f1;      // 主色调
    --success-color: #10b981;      // 成功色
    --danger-color: #ef4444;       // 危险色
    --warning-color: #f59e0b;      // 警告色
    /* ... 更多颜色变量 */
}
```

## 🏗️ 项目结构

```
systemd-webui/
├── server.js                 # Node.js 后端服务器
├── package.json              # 项目配置和依赖
├── public/                   # 前端静态文件
│   ├── index.html           # 主页面
│   ├── app.js               # 前端 JavaScript
│   └── style.css            # 样式表
└── README.md                # 项目文档
```

### 架构设计

#### 后端 (Node.js + Express)
- **API 路由**: RESTful API 设计
- **WebSocket**: 实时状态推送
- **systemctl 集成**: 直接调用系统命令
- **文件操作**: 安全的配置文件管理

#### 前端 (Vanilla JavaScript)
- **模块化设计**: 6 个专业类分工协作
  - `DOMHelper`: DOM 操作工具
  - `APIClient`: HTTP 请求客户端
  - `NotificationManager`: 通知管理
  - `ModalManager`: 模态框管理
  - `ServiceManager`: 服务操作管理
  - `ServiceTableRenderer`: 表格渲染
  - `SystemdWebUI`: 主应用控制器

## 🔒 安全考虑

### 权限管理
- 需要适当的系统权限来管理服务
- 建议通过 sudo 配置限制操作权限
- 仅允许管理用户创建的服务文件

### 文件安全
- 自动备份原始配置文件
- 验证文件路径防止目录遍历
- 只能编辑 `/etc/systemd/system/` 下的服务

### 输入验证
- 服务名称格式验证
- 配置文件内容检查
- API 参数类型验证

## 🤝 贡献指南

欢迎贡献代码、报告问题或提出建议！

### 开发环境
1. Fork 项目
2. 创建功能分支: `git checkout -b feature/new-feature`
3. 提交更改: `git commit -am 'Add new feature'`
4. 推送分支: `git push origin feature/new-feature`
5. 提交 Pull Request

### 代码规范
- 使用一致的代码风格
- 添加适当的注释
- 遵循现有的架构模式
- 确保向后兼容性

## 📝 更新日志

### v1.0.0
- ✨ 基础服务管理功能
- ✨ 现代化 Web 界面
- ✨ 实时状态更新
- ✨ 响应式设计
- ✨ 暗色主题支持
- ✨ URL 参数控制
- ✨ 智能缓存优化

## 📄 许可证

本项目采用 [MIT 许可证](LICENSE)。

## 🙏 致谢

感谢以下开源项目的支持:
- [Express.js](https://expressjs.com/) - Web 框架
- [WebSocket](https://github.com/websockets/ws) - 实时通信
- [Multer](https://github.com/expressjs/multer) - 文件上传

## 📞 支持

如果您遇到问题或有任何建议，请:
- 提交 [GitHub Issue](issues)
- 查看 [文档](README.md)
- 联系维护者

---

**SystemD Web UI** - 让系统服务管理变得简单而高效 🚀