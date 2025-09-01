// 配置常量
const CONFIG = {
    WEBSOCKET_RECONNECT_DELAY: 3000,
    NOTIFICATION_DURATION: 5000,
    DEFAULT_PAGE_LIMIT: 20
};

// DOM 工具类
class DOMHelper {
    static $(selector) {
        return document.querySelector(selector);
    }
    
    static $$(selector) {
        return document.querySelectorAll(selector);
    }
    
    static createElement(tag, className, textContent) {
        const element = document.createElement(tag);
        if (className) element.className = className;
        if (textContent) element.textContent = textContent;
        return element;
    }
}

// API 客户端类
class APIClient {
    static async request(url, options = {}) {
        const response = await fetch(url, {
            headers: {
                'Content-Type': 'application/json',
                ...options.headers
            },
            ...options
        });
        
        if (!response.ok) {
            const error = await response.json().catch(() => ({ error: 'Network error' }));
            throw new Error(error.error || `HTTP ${response.status}`);
        }
        
        return response.json();
    }
    
    static async get(url) {
        return this.request(url);
    }
    
    static async post(url, data) {
        return this.request(url, {
            method: 'POST',
            body: JSON.stringify(data)
        });
    }
    
    static async delete(url) {
        return this.request(url, { method: 'DELETE' });
    }
}

// 通知管理器
class NotificationManager {
    constructor() {
        this.notification = DOMHelper.$('#notification');
    }
    
    show(message, type = 'info') {
        this.notification.textContent = message;
        this.notification.className = `notification ${type}`;
        this.notification.classList.add('show');
        
        setTimeout(() => {
            this.notification.classList.remove('show');
        }, CONFIG.NOTIFICATION_DURATION);
    }
    
    success(message) { this.show(message, 'success'); }
    error(message) { this.show(message, 'error'); }
    info(message) { this.show(message, 'info'); }
}

// 模态框管理器
class ModalManager {
    static open(modalId) {
        const modal = DOMHelper.$(`#${modalId}`);
        if (modal) {
            modal.style.display = 'block';
            document.body.classList.add('modal-open');
        }
    }
    
    static close(modalId) {
        const modal = DOMHelper.$(`#${modalId}`);
        if (modal) {
            modal.style.display = 'none';
            document.body.classList.remove('modal-open');
        }
    }
    
    static closeAll() {
        DOMHelper.$$('.modal').forEach(modal => {
            modal.style.display = 'none';
        });
        document.body.classList.remove('modal-open');
    }
}

// 服务管理器
class ServiceManager {
    constructor(notificationManager) {
        this.notifications = notificationManager;
    }
    
    async getServices(page = 1, limit = CONFIG.DEFAULT_PAGE_LIMIT, search = '') {
        const params = new URLSearchParams({ page, limit, search });
        return APIClient.get(`/api/services?${params}`);
    }
    
    async getServiceStatus(serviceName) {
        return APIClient.get(`/api/service/${serviceName}/status`);
    }
    
    async performAction(serviceName, action) {
        return APIClient.post(`/api/service/${serviceName}/${action}`);
    }
    
    async getServiceLogs(serviceName, lines = 100) {
        return APIClient.get(`/api/service/${serviceName}/logs?lines=${lines}`);
    }
    
    async getServiceConfig(serviceName) {
        return APIClient.get(`/api/service/${serviceName}/config`);
    }
    
    async updateServiceConfig(serviceName, content) {
        return APIClient.post(`/api/service/${serviceName}/config`, { content });
    }
    
    async deleteService(serviceName) {
        return APIClient.delete(`/api/service/${serviceName}`);
    }
    
    async createService(formData) {
        const response = await fetch('/api/service/create', {
            method: 'POST',
            body: formData
        });
        
        if (!response.ok) {
            const error = await response.json().catch(() => ({ error: 'Network error' }));
            throw new Error(error.error || `HTTP ${response.status}`);
        }
        
        return response.json();
    }
}

// 服务表格渲染器
class ServiceTableRenderer {
    constructor(tableBody) {
        this.tableBody = tableBody;
    }
    
    render(services) {
        this.tableBody.innerHTML = '';
        
        if (services.length === 0) {
            this.renderEmptyState();
            return;
        }
        
        services.forEach(service => {
            const row = this.createServiceRow(service);
            this.tableBody.appendChild(row);
        });
    }
    
    renderEmptyState() {
        const row = document.createElement('tr');
        row.innerHTML = '<td colspan="6" class="loading">未找到服务</td>';
        this.tableBody.appendChild(row);
    }
    
    createServiceRow(service) {
        const row = document.createElement('tr');
        const statusClass = this.getStatusClass(service.active);
        
        row.innerHTML = `
            <td>
                <span class="service-name" data-service="${service.name}">${service.name}</span>
            </td>
            <td>${service.load}</td>
            <td>
                <span class="status-badge ${statusClass}">
                    <span class="status-dot"></span>
                    ${service.active}
                </span>
            </td>
            <td>${service.sub}</td>
            <td>${service.description}</td>
            <td class="actions">
                <button class="btn btn-success btn-sm" onclick="app.performQuickAction('${service.name}', 'start')" 
                        ${service.active === 'active' ? 'disabled' : ''}>
                    ▶️ 启动
                </button>
                <button class="btn btn-danger btn-sm" onclick="app.performQuickAction('${service.name}', 'stop')" 
                        ${service.active !== 'active' ? 'disabled' : ''}>
                    ⏹️ 停止
                </button>
                <button class="btn btn-warning btn-sm" onclick="app.performQuickAction('${service.name}', 'restart')">
                    🔄 重启
                </button>
            </td>
        `;
        
        // 绑定服务名点击事件
        const serviceName = row.querySelector('.service-name');
        serviceName.addEventListener('click', () => app.showServiceModal(service.name));
        
        return row;
    }
    
    getStatusClass(status) {
        if (status === 'active') return 'status-active';
        if (status === 'failed') return 'status-failed';
        return 'status-inactive';
    }
}

// 主应用类
class SystemdWebUI {
    constructor() {
        this.currentPage = 1;
        this.pageLimit = CONFIG.DEFAULT_PAGE_LIMIT;
        this.searchQuery = '';
        this.currentService = null;
        this.currentServicePath = null;
        
        this.notifications = new NotificationManager();
        this.serviceManager = new ServiceManager(this.notifications);
        this.tableRenderer = new ServiceTableRenderer(DOMHelper.$('#servicesTableBody'));
        
        this.initializeElements();
        this.bindEvents();
        this.connectWebSocket();
        this.checkUrlParameters();
        this.loadServices();
    }
    
    initializeElements() {
        // 基本元素
        this.elements = {
            searchInput: DOMHelper.$('#searchInput'),
            searchBtn: DOMHelper.$('#searchBtn'),
            refreshBtn: DOMHelper.$('#refreshBtn'),
            createServiceBtn: DOMHelper.$('#createServiceBtn'),
            firstPageBtn: DOMHelper.$('#firstPageBtn'),
            prevPageBtn: DOMHelper.$('#prevPageBtn'),
            nextPageBtn: DOMHelper.$('#nextPageBtn'),
            lastPageBtn: DOMHelper.$('#lastPageBtn'),
            pageInfo: DOMHelper.$('#pageInfo'),
            paginationInfo: DOMHelper.$('#paginationInfo'),
            
            // 模态框元素
            modalTitle: DOMHelper.$('#modalTitle'),
            serviceStatus: DOMHelper.$('#serviceStatus'),
            serviceLogs: DOMHelper.$('#serviceLogs'),
            logLines: DOMHelper.$('#logLines'),
            loadLogsBtn: DOMHelper.$('#loadLogsBtn'),
            
            // 服务操作按钮
            startBtn: DOMHelper.$('#startBtn'),
            stopBtn: DOMHelper.$('#stopBtn'),
            restartBtn: DOMHelper.$('#restartBtn'),
            enableBtn: DOMHelper.$('#enableBtn'),
            disableBtn: DOMHelper.$('#disableBtn'),
            editConfigBtn: DOMHelper.$('#editConfigBtn'),
            
            // 创建服务相关
            createServiceForm: DOMHelper.$('#createServiceForm'),
            newServiceName: DOMHelper.$('#newServiceName'),
            serviceContent: DOMHelper.$('#serviceContent'),
            serviceFile: DOMHelper.$('#serviceFile'),
            
            // 编辑配置相关
            editConfigForm: DOMHelper.$('#editConfigForm'),
            configContent: DOMHelper.$('#configContent'),
            configFileInfo: DOMHelper.$('#configFileInfo'),
            reloadConfigBtn: DOMHelper.$('#reloadConfigBtn'),
            deleteServiceBtn: DOMHelper.$('#deleteServiceBtn'),
            
            // 删除确认相关
            deleteServiceName: DOMHelper.$('#deleteServiceName'),
            deleteServicePath: DOMHelper.$('#deleteServicePath'),
            confirmDeleteBtn: DOMHelper.$('#confirmDeleteBtn'),
            cancelDeleteBtn: DOMHelper.$('#cancelDeleteBtn'),
            
            // URL 操作确认相关
            urlActionTitle: DOMHelper.$('#urlActionTitle'),
            urlActionMessage: DOMHelper.$('#urlActionMessage'),
            confirmUrlActionBtn: DOMHelper.$('#confirmUrlActionBtn'),
            cancelUrlActionBtn: DOMHelper.$('#cancelUrlActionBtn')
        };
    }
    
    bindEvents() {
        // 搜索事件
        this.elements.searchBtn.addEventListener('click', () => this.handleSearch());
        this.elements.searchInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') this.handleSearch();
        });
        
        // 基本操作事件
        this.elements.refreshBtn.addEventListener('click', () => this.loadServices());
        this.elements.createServiceBtn.addEventListener('click', () => this.showCreateServiceModal());
        
        // 分页事件
        this.elements.firstPageBtn.addEventListener('click', () => this.goToPage(1));
        this.elements.prevPageBtn.addEventListener('click', () => this.changePage(-1));
        this.elements.nextPageBtn.addEventListener('click', () => this.changePage(1));
        this.elements.lastPageBtn.addEventListener('click', () => this.goToLastPage());
        
        // 日志和配置事件
        this.elements.loadLogsBtn.addEventListener('click', () => this.loadServiceLogs());
        this.elements.logLines.addEventListener('change', () => this.loadServiceLogs());
        this.elements.editConfigBtn.addEventListener('click', () => this.showEditConfigModal());
        this.elements.reloadConfigBtn.addEventListener('click', () => this.loadServiceConfig());
        this.elements.deleteServiceBtn.addEventListener('click', () => this.showDeleteConfirmModal());
        
        // 服务操作事件
        const actions = ['start', 'stop', 'restart', 'enable', 'disable'];
        actions.forEach(action => {
            this.elements[`${action}Btn`].addEventListener('click', () => this.performServiceAction(action));
        });
        
        // 模态框关闭事件
        DOMHelper.$$('.close').forEach(closeBtn => {
            closeBtn.addEventListener('click', (e) => {
                const modal = e.target.closest('.modal');
                if (modal) {
                    this.closeModalWithConfirmation(modal);
                }
            });
        });
        
        // 点击模态框背景关闭（但排除表单类模态框）
        window.addEventListener('click', (e) => {
            if (e.target.classList.contains('modal')) {
                const modalId = e.target.id;
                // 只允许查看类模态框点击背景关闭，表单类模态框需要明确操作
                const allowBackgroundClose = ['serviceModal'];
                
                if (allowBackgroundClose.includes(modalId)) {
                    e.target.style.display = 'none';
                    document.body.classList.remove('modal-open');
                }
            }
        });
        
        // 表单事件
        this.elements.createServiceForm.addEventListener('submit', (e) => this.handleCreateService(e));
        this.elements.editConfigForm.addEventListener('submit', (e) => this.handleEditConfig(e));
        
        // 取消按钮事件
        DOMHelper.$('#cancelCreateBtn').addEventListener('click', () => {
            const modal = DOMHelper.$('#createServiceModal');
            this.closeModalWithConfirmation(modal);
        });
        DOMHelper.$('#cancelEditBtn').addEventListener('click', () => {
            const modal = DOMHelper.$('#editConfigModal');
            this.closeModalWithConfirmation(modal);
        });
        this.elements.cancelDeleteBtn.addEventListener('click', () => ModalManager.close('deleteConfirmModal'));
        this.elements.confirmDeleteBtn.addEventListener('click', () => this.handleDeleteService());
        
        // URL 操作确认事件
        this.elements.cancelUrlActionBtn.addEventListener('click', () => this.cancelUrlAction());
        this.elements.confirmUrlActionBtn.addEventListener('click', () => this.executeUrlAction());
        
        // 输入类型切换
        DOMHelper.$$('input[name="inputType"]').forEach(radio => {
            radio.addEventListener('change', () => this.toggleInputType());
        });
    }
    
    connectWebSocket() {
        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const wsUrl = `${protocol}//${window.location.host}`;
        
        this.ws = new WebSocket(wsUrl);
        
        this.ws.onopen = () => console.log('WebSocket 已连接');
        this.ws.onmessage = (event) => this.handleWebSocketMessage(event);
        this.ws.onclose = () => {
            console.log('WebSocket 已断开，尝试重新连接...');
            setTimeout(() => this.connectWebSocket(), CONFIG.WEBSOCKET_RECONNECT_DELAY);
        };
        this.ws.onerror = (error) => console.error('WebSocket 错误:', error);
    }
    
    handleWebSocketMessage(event) {
        const data = JSON.parse(event.data);
        if (data.type === 'services' && this.searchQuery === '' && this.currentPage === 1) {
            const limitedServices = data.data.slice(0, this.pageLimit);
            this.updateServicesTable({
                services: limitedServices,
                total: data.data.length,
                page: 1,
                limit: this.pageLimit,
                totalPages: Math.ceil(data.data.length / this.pageLimit)
            });
        }
    }
    
    async loadServices() {
        try {
            const data = await this.serviceManager.getServices(this.currentPage, this.pageLimit, this.searchQuery);
            this.updateServicesTable(data);
            // 加载完成后恢复按钮状态
            this.setLoadingState(false);
        } catch (error) {
            this.notifications.error(`加载服务失败: ${error.message}`);
            this.setLoadingState(false);
        }
    }
    
    updateServicesTable(data) {
        this.tableRenderer.render(data.services);
        this.updatePagination(data);
    }
    
    updatePagination(data) {
        this.elements.pageInfo.textContent = `第 ${data.page} 页 共 ${data.totalPages} 页`;
        this.elements.paginationInfo.textContent = `显示 ${data.services.length} 条，共 ${data.total} 个服务`;
        
        // 存储总页数用于末页跳转
        this.totalPages = data.totalPages;
        
        // 更新按钮状态（非加载状态下）
        if (!this.elements.firstPageBtn.style.cursor) {
            this.elements.firstPageBtn.disabled = data.page <= 1;
            this.elements.prevPageBtn.disabled = data.page <= 1;
            this.elements.nextPageBtn.disabled = data.page >= data.totalPages;
            this.elements.lastPageBtn.disabled = data.page >= data.totalPages;
        }
    }
    
    handleSearch() {
        this.searchQuery = this.elements.searchInput.value.trim();
        this.currentPage = 1;
        this.setLoadingState(true);
        this.loadServices();
    }
    
    changePage(direction) {
        // 立即禁用分页按钮，显示加载状态
        this.setLoadingState(true);
        this.currentPage += direction;
        this.loadServices();
    }
    
    goToPage(pageNumber) {
        this.setLoadingState(true);
        this.currentPage = pageNumber;
        this.loadServices();
    }
    
    goToLastPage() {
        if (this.totalPages) {
            this.setLoadingState(true);
            this.currentPage = this.totalPages;
            this.loadServices();
        }
    }
    
    setLoadingState(isLoading) {
        // 设置分页按钮状态
        const paginationBtns = [
            this.elements.firstPageBtn,
            this.elements.prevPageBtn,
            this.elements.nextPageBtn,
            this.elements.lastPageBtn
        ];
        
        paginationBtns.forEach(btn => {
            btn.disabled = isLoading;
            if (isLoading) {
                btn.style.opacity = '0.6';
                btn.style.cursor = 'wait';
            } else {
                btn.style.opacity = '';
                btn.style.cursor = '';
            }
        });
        
        // 设置页面信息显示
        if (isLoading) {
            this.elements.pageInfo.textContent = '加载中...';
        }
    }
    
    async showServiceModal(serviceName) {
        this.currentService = serviceName;
        this.elements.modalTitle.textContent = `服务: ${serviceName}`;
        ModalManager.open('serviceModal');
        
        await Promise.all([
            this.loadServiceStatus(),
            this.loadServiceLogs()
        ]);
    }
    
    async loadServiceStatus() {
        try {
            const data = await this.serviceManager.getServiceStatus(this.currentService);
            this.elements.serviceStatus.innerHTML = `<pre>${data.status}</pre>`;
        } catch (error) {
            this.elements.serviceStatus.innerHTML = `<div class="error">加载状态失败: ${error.message}</div>`;
        }
    }
    
    async loadServiceLogs() {
        if (!this.currentService) return;
        
        try {
            // 显示加载状态
            this.elements.serviceLogs.textContent = '正在加载日志...';
            this.elements.loadLogsBtn.disabled = true;
            this.elements.loadLogsBtn.textContent = '🔄 加载中...';
            
            const lines = this.elements.logLines.value;
            const data = await this.serviceManager.getServiceLogs(this.currentService, lines);
            this.elements.serviceLogs.textContent = data.logs || '暂无日志';
        } catch (error) {
            this.elements.serviceLogs.textContent = `加载日志失败: ${error.message}`;
        } finally {
            // 恢复按钮状态
            this.elements.loadLogsBtn.disabled = false;
            this.elements.loadLogsBtn.textContent = '🔄 刷新日志';
        }
    }
    
    async performServiceAction(action) {
        if (!this.currentService) return;
        
        try {
            const data = await this.serviceManager.performAction(this.currentService, action);
            this.notifications.success(data.message);
            await this.loadServiceStatus();
            this.loadServices();
        } catch (error) {
            this.notifications.error(`错误: ${error.message}`);
        }
    }
    
    showCreateServiceModal() {
        ModalManager.open('createServiceModal');
        this.elements.newServiceName.value = '';
        this.elements.serviceContent.value = this.getDefaultServiceTemplate();
        this.elements.serviceFile.value = '';
    }
    
    getDefaultServiceTemplate() {
        return `[Unit]
Description=我的服务
After=network.target

[Service]
WorkingDirectory=/opt/myapp
ExecStart=/opt/myapp/start.sh
ExecReload=/bin/kill -HUP $MAINPID
Restart=always
KillMode=process
LimitCORE=infinity

[Install]
WantedBy=multi-user.target`;
    }
    
    toggleInputType() {
        const inputType = DOMHelper.$('input[name="inputType"]:checked').value;
        const textInput = DOMHelper.$('#textInput');
        const fileInput = DOMHelper.$('#fileInput');
        
        if (inputType === 'text') {
            textInput.style.display = 'block';
            fileInput.style.display = 'none';
        } else {
            textInput.style.display = 'none';
            fileInput.style.display = 'block';
        }
    }
    
    async handleCreateService(e) {
        e.preventDefault();
        
        try {
            const formData = new FormData(this.elements.createServiceForm);
            const data = await this.serviceManager.createService(formData);
            
            this.notifications.success(data.message);
            ModalManager.close('createServiceModal');
            this.loadServices();
        } catch (error) {
            this.notifications.error(`错误: ${error.message}`);
        }
    }
    
    async showEditConfigModal() {
        if (!this.currentService) return;
        
        DOMHelper.$('#editConfigModalTitle').textContent = `编辑服务配置: ${this.currentService}`;
        ModalManager.open('editConfigModal');
        
        await this.loadServiceConfig();
    }
    
    async loadServiceConfig() {
        try {
            const data = await this.serviceManager.getServiceConfig(this.currentService);
            this.elements.configContent.value = data.content;
            
            let infoText = `文件路径: ${data.path}`;
            let infoClass = 'config-file-info';
            
            if (data.readonly) {
                infoText += ' (系统默认服务，编辑后将复制到 /etc/systemd/system/)';
                infoClass += ' readonly';
                this.elements.deleteServiceBtn.style.display = 'none';
            } else {
                this.elements.deleteServiceBtn.style.display = 'inline-block';
            }
            
            this.elements.configFileInfo.textContent = infoText;
            this.elements.configFileInfo.className = infoClass;
            this.currentServicePath = data.path;
        } catch (error) {
            this.notifications.error(`错误: ${error.message}`);
        }
    }
    
    async handleEditConfig(e) {
        e.preventDefault();
        
        if (!this.currentService) return;
        
        try {
            const data = await this.serviceManager.updateServiceConfig(
                this.currentService,
                this.elements.configContent.value
            );
            
            this.notifications.success(data.message);
            ModalManager.close('editConfigModal');
            await this.loadServiceStatus();
        } catch (error) {
            this.notifications.error(`错误: ${error.message}`);
        }
    }
    
    showDeleteConfirmModal() {
        if (!this.currentService) return;
        
        this.elements.deleteServiceName.textContent = this.currentService;
        this.elements.deleteServicePath.textContent = this.currentServicePath || '未知路径';
        ModalManager.open('deleteConfirmModal');
    }
    
    async handleDeleteService() {
        if (!this.currentService) return;
        
        try {
            const data = await this.serviceManager.deleteService(this.currentService);
            this.notifications.success(data.message);
            
            ModalManager.closeAll();
            this.loadServices();
        } catch (error) {
            this.notifications.error(`错误: ${error.message}`);
        }
    }
    
    // 确认关闭模态框（防止意外丢失表单数据）
    closeModalWithConfirmation(modal) {
        const modalId = modal.id;
        const formModals = ['createServiceModal', 'editConfigModal'];
        
        if (formModals.includes(modalId)) {
            // 检查表单是否有内容
            const hasContent = this.checkFormHasContent(modalId);
            
            if (hasContent) {
                const confirmed = confirm('您有未保存的更改，确定要关闭吗？');
                if (!confirmed) {
                    return; // 用户取消，不关闭模态框
                }
            }
        }
        
        // 关闭模态框
        modal.style.display = 'none';
        document.body.classList.remove('modal-open');
    }
    
    // 快捷操作方法
    async performQuickAction(serviceName, action) {
        try {
            const data = await this.serviceManager.performAction(serviceName, action);
            this.notifications.success(data.message);
            // 刷新服务列表以更新按钮状态
            this.loadServices();
        } catch (error) {
            this.notifications.error(`错误: ${error.message}`);
        }
    }
    
    // 检查表单是否有内容
    checkFormHasContent(modalId) {
        if (modalId === 'createServiceModal') {
            const serviceName = this.elements.newServiceName.value.trim();
            const serviceContent = this.elements.serviceContent.value.trim();
            const defaultTemplate = this.getDefaultServiceTemplate();
            
            return serviceName !== '' || serviceContent !== defaultTemplate;
        }
        
        if (modalId === 'editConfigModal') {
            // 编辑配置模态框总是认为有内容，因为是编辑现有配置
            return true;
        }
        
        return false;
    }
    
    // URL 参数处理
    checkUrlParameters() {
        const urlParams = new URLSearchParams(window.location.search);
        const cmd = urlParams.get('cmd');
        const service = urlParams.get('service');
        
        if (cmd && service) {
            this.handleUrlCommand(cmd, service);
        }
    }
    
    handleUrlCommand(cmd, serviceName) {
        const actionMap = {
            'start': { text: '启动', class: 'btn-success' },
            'stop': { text: '停止', class: 'btn-danger' },
            'restart': { text: '重启', class: 'btn-warning' },
            'enable': { text: '启用', class: 'btn-primary' },
            'disable': { text: '禁用', class: 'btn-secondary' }
        };
        
        const action = actionMap[cmd];
        if (!action) {
            this.notifications.error(`不支持的操作: ${cmd}`);
            this.clearUrlAndRedirect();
            return;
        }
        
        // 设置待执行的操作
        this.pendingUrlAction = { cmd, serviceName };
        
        // 更新模态框内容
        this.elements.urlActionTitle.textContent = `确认${action.text}服务`;
        this.elements.urlActionMessage.textContent = `确认要${action.text}服务 "${serviceName}" 吗？`;
        
        // 更新确认按钮样式
        this.elements.confirmUrlActionBtn.className = `btn ${action.class}`;
        this.elements.confirmUrlActionBtn.textContent = `确认${action.text}`;
        
        // 显示确认模态框
        ModalManager.open('urlActionModal');
    }
    
    async executeUrlAction() {
        if (!this.pendingUrlAction) return;
        
        const { cmd, serviceName } = this.pendingUrlAction;
        
        try {
            this.elements.confirmUrlActionBtn.disabled = true;
            this.elements.confirmUrlActionBtn.textContent = '执行中...';
            
            const data = await this.serviceManager.performAction(serviceName, cmd);
            this.notifications.success(data.message);
            
            // 执行成功后关闭模态框并跳转
            ModalManager.close('urlActionModal');
            this.clearUrlAndRedirect();
        } catch (error) {
            this.notifications.error(`操作失败: ${error.message}`);
            this.elements.confirmUrlActionBtn.disabled = false;
            
            const actionMap = {
                'start': '确认启动',
                'stop': '确认停止', 
                'restart': '确认重启',
                'enable': '确认启用',
                'disable': '确认禁用'
            };
            this.elements.confirmUrlActionBtn.textContent = actionMap[cmd] || '确认';
        }
    }
    
    cancelUrlAction() {
        ModalManager.close('urlActionModal');
        this.clearUrlAndRedirect();
    }
    
    clearUrlAndRedirect() {
        // 清理 URL 参数并跳转到首页
        const url = new URL(window.location);
        url.search = '';
        window.history.replaceState({}, document.title, url.toString());
        this.pendingUrlAction = null;
    }
}

// 全局应用实例
let app;

// DOM 加载完成后初始化应用
document.addEventListener('DOMContentLoaded', () => {
    app = new SystemdWebUI();
});