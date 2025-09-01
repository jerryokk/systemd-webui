const express = require('express');
const { exec, spawn } = require('child_process');
const WebSocket = require('ws');
const fs = require('fs');
const path = require('path');
const multer = require('multer');

// 配置常量
const CONFIG = {
    PORT: 4567,
    WEBSOCKET_INTERVAL: 5000,
    USER_SERVICE_PATH: '/etc/systemd/system/',
    VALID_ACTIONS: ['start', 'stop', 'restart', 'enable', 'disable'],
    CACHE_DURATION: 5000 // 缓存5秒
};

// 服务列表缓存
let serviceCache = {
    data: null,
    timestamp: 0
};

const app = express();
app.use(express.json());
app.use(express.static('public'));

const storage = multer.memoryStorage();
const upload = multer({ storage: storage });

// 工具函数
const execSystemctl = (command, serviceName = '') => {
    return new Promise((resolve, reject) => {
        const cmd = serviceName ? `systemctl ${command} ${serviceName}` : `systemctl ${command}`;
        exec(cmd, (error, stdout, stderr) => {
            if (error && command !== 'status') {
                reject({ error: error.message, stderr });
            } else {
                resolve({ stdout, stderr, success: !error });
            }
        });
    });
};

const getServicePath = async (serviceName) => {
    const showResult = await execSystemctl(`show ${serviceName} --property=FragmentPath --no-pager`);
    const fragmentPath = showResult.stdout.trim().replace('FragmentPath=', '');
    return fragmentPath;
};

const isUserService = (path) => path.startsWith(CONFIG.USER_SERVICE_PATH);

const createBackup = (originalPath, suffix = 'backup') => {
    const backupPath = `${originalPath}.${suffix}.${Date.now()}`;
    if (fs.existsSync(originalPath)) {
        fs.copyFileSync(originalPath, backupPath);
    }
    return backupPath;
};

// 服务列表解析（带缓存）
const parseServiceList = async (useCache = true) => {
    const now = Date.now();
    
    // 检查缓存是否有效
    if (useCache && serviceCache.data && (now - serviceCache.timestamp) < CONFIG.CACHE_DURATION) {
        return serviceCache.data;
    }
    
    const [unitFilesResult, unitsResult] = await Promise.all([
        execSystemctl('list-unit-files --type=service --no-pager'),
        execSystemctl('list-units --type=service --all --no-pager')
    ]);

    const serviceFiles = new Map();
    const runningServices = new Map();
    
    // 解析服务文件
    unitFilesResult.stdout.split('\n').slice(1).forEach(line => {
        if (line.trim() && !line.includes('unit files listed')) {
            const parts = line.trim().split(/\s+/);
            if (parts.length >= 2 && parts[0].endsWith('.service')) {
                serviceFiles.set(parts[0], { name: parts[0], enabled: parts[1] });
            }
        }
    });
    
    // 解析运行状态
    unitsResult.stdout.split('\n').slice(1).forEach(line => {
        if (line.trim()) {
            const parts = line.trim().split(/\s+/);
            if (parts.length >= 4) {
                runningServices.set(parts[0], {
                    load: parts[1],
                    active: parts[2],
                    sub: parts[3],
                    description: parts.slice(4).join(' ')
                });
            }
        }
    });
    
    // 合并数据
    const services = [];
    for (const [serviceName, fileInfo] of serviceFiles) {
        const runInfo = runningServices.get(serviceName) || {
            load: 'loaded',
            active: 'inactive',
            sub: 'dead',
            description: ''
        };
        
        services.push({
            name: serviceName,
            load: runInfo.load,
            active: runInfo.active,
            sub: runInfo.sub,
            description: runInfo.description,
            enabled: fileInfo.enabled
        });
    }
    
    // 更新缓存
    serviceCache.data = services;
    serviceCache.timestamp = now;
    
    return services;
};

// 清除缓存的辅助函数
const clearServiceCache = () => {
    serviceCache.data = null;
    serviceCache.timestamp = 0;
};

// API路由
app.get('/api/services', async (req, res) => {
    try {
        const { page = 1, limit = 20, search = '' } = req.query;
        let services = await parseServiceList();
        
        if (search) {
            const searchLower = search.toLowerCase();
            services = services.filter(service => 
                service.name.toLowerCase().includes(searchLower) ||
                service.description.toLowerCase().includes(searchLower)
            );
        }
        
        const startIndex = (page - 1) * limit;
        const paginatedServices = services.slice(startIndex, startIndex + parseInt(limit));
        
        res.json({
            services: paginatedServices,
            total: services.length,
            page: parseInt(page),
            limit: parseInt(limit),
            totalPages: Math.ceil(services.length / limit)
        });
    } catch (error) {
        res.status(500).json({ error: `获取服务列表失败: ${error.message}` });
    }
});

app.get('/api/service/:name/status', async (req, res) => {
    try {
        const result = await execSystemctl('status', req.params.name);
        res.json({ status: result.stdout, active: result.success });
    } catch (error) {
        res.json({ status: error.stderr || error.error, active: false });
    }
});

app.post('/api/service/:name/:action', async (req, res) => {
    try {
        const { name, action } = req.params;
        
        if (!CONFIG.VALID_ACTIONS.includes(action)) {
            return res.status(400).json({ error: '无效的操作' });
        }
        
        const result = await execSystemctl(action, name);
        const actionText = { start: '启动', stop: '停止', restart: '重启', enable: '启用', disable: '禁用' }[action];
        
        // 清除缓存以确保下次获取最新状态
        clearServiceCache();
        
        res.json({ 
            success: true, 
            message: `服务 ${name} ${actionText}成功`,
            output: result.stdout
        });
    } catch (error) {
        res.status(500).json({ 
            success: false, 
            error: `操作失败: ${error.error || error.stderr}` 
        });
    }
});

app.get('/api/service/:name/logs', (req, res) => {
    const { name } = req.params;
    const { lines = 100 } = req.query;
    
    const journalctl = spawn('journalctl', ['-u', name, '-n', lines.toString(), '--no-pager']);
    let output = '';
    
    journalctl.stdout.on('data', (data) => output += data.toString());
    journalctl.stderr.on('data', (data) => output += data.toString());
    journalctl.on('close', () => res.json({ logs: output }));
});

app.get('/api/service/:name/config', async (req, res) => {
    try {
        const fragmentPath = await getServicePath(req.params.name);
        
        if (!fragmentPath) {
            return res.status(404).json({ error: '无法找到服务配置文件路径' });
        }
        
        if (!fs.existsSync(fragmentPath)) {
            return res.status(404).json({ error: '服务配置文件不存在' });
        }
        
        const content = fs.readFileSync(fragmentPath, 'utf8');
        res.json({ 
            content, 
            path: fragmentPath,
            readonly: !isUserService(fragmentPath)
        });
    } catch (error) {
        res.status(500).json({ error: `读取配置文件失败: ${error.message}` });
    }
});

app.post('/api/service/:name/config', async (req, res) => {
    try {
        const { name } = req.params;
        const { content } = req.body;
        
        if (!content) {
            return res.status(400).json({ error: '配置文件内容不能为空' });
        }
        
        const originalPath = await getServicePath(name);
        const servicePath = isUserService(originalPath) ? originalPath : `${CONFIG.USER_SERVICE_PATH}${name}.service`;
        
        // 备份原文件
        let backupPath;
        if (fs.existsSync(servicePath)) {
            backupPath = createBackup(servicePath);
        } else if (originalPath && fs.existsSync(originalPath)) {
            backupPath = createBackup(originalPath);
        }
        
        fs.writeFileSync(servicePath, content);
        await execSystemctl('daemon-reload');
        
        // 清除缓存
        clearServiceCache();
        
        res.json({ 
            success: true, 
            message: `服务 ${name} 配置文件更新成功`,
            backupPath,
            newPath: servicePath
        });
    } catch (error) {
        res.status(500).json({ 
            success: false, 
            error: `更新配置文件失败: ${error.message}` 
        });
    }
});

app.delete('/api/service/:name', async (req, res) => {
    try {
        const { name } = req.params;
        const fragmentPath = await getServicePath(name);
        
        if (!fragmentPath) {
            return res.status(404).json({ error: '无法找到服务配置文件' });
        }
        
        if (!isUserService(fragmentPath)) {
            return res.status(403).json({ error: '不能删除系统默认服务，只能删除用户创建的服务' });
        }
        
        // 停止并禁用服务
        try {
            await Promise.all([
                execSystemctl('stop', name),
                execSystemctl('disable', name)
            ]);
        } catch (error) {
            // 忽略错误，继续删除
        }
        
        // 备份并删除文件
        const backupPath = createBackup(fragmentPath, 'deleted');
        fs.unlinkSync(fragmentPath);
        
        // 清理systemd
        await execSystemctl('daemon-reload');
        try {
            await execSystemctl('reset-failed', name);
        } catch (error) {
            // 忽略重置失败的错误
        }
        
        // 清除缓存
        clearServiceCache();
        
        res.json({
            success: true,
            message: `服务 ${name} 删除成功`,
            backupPath
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            error: `删除服务失败: ${error.message}`
        });
    }
});

app.post('/api/service/create', upload.single('serviceFile'), async (req, res) => {
    try {
        const { serviceName, serviceContent } = req.body;
        
        if (!serviceName || (!serviceContent && !req.file)) {
            return res.status(400).json({ error: '服务名称和内容是必需的' });
        }
        
        const content = req.file ? req.file.buffer.toString() : serviceContent;
        const servicePath = `${CONFIG.USER_SERVICE_PATH}${serviceName}.service`;
        
        fs.writeFileSync(servicePath, content);
        await execSystemctl('daemon-reload');
        
        // 清除缓存
        clearServiceCache();
        
        res.json({ 
            success: true, 
            message: `服务 ${serviceName} 创建成功` 
        });
    } catch (error) {
        res.status(500).json({ 
            success: false, 
            error: `创建失败: ${error.message}` 
        });
    }
});

// 启动服务器
const server = app.listen(CONFIG.PORT, () => {
    console.log(`SystemD 管理界面已启动，访问地址: http://localhost:${CONFIG.PORT}`);
});

// WebSocket
const wss = new WebSocket.Server({ server });

wss.on('connection', (ws) => {
    console.log('WebSocket 已连接');
    
    const sendServiceStatus = async () => {
        try {
            // WebSocket 更新时不使用缓存，获取最新数据
            const services = await parseServiceList(false);
            ws.send(JSON.stringify({ type: 'services', data: services }));
        } catch (error) {
            ws.send(JSON.stringify({ type: 'error', message: error.message }));
        }
    };
    
    const interval = setInterval(sendServiceStatus, CONFIG.WEBSOCKET_INTERVAL);
    
    ws.on('close', () => {
        clearInterval(interval);
        console.log('WebSocket 已断开');
    });
    
    sendServiceStatus();
});