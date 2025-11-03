import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';

/**
 * 嵌套的配置结构
 */
interface NestedConfig {
    [key: string]: string | NestedConfig;
}

/**
 * 文件别名存储管理器
 */
export class FileAliasStorage {
    // private static readonly CONFIG_FILE = 'alias_config.json';
    private aliases: Map<string, string>;
    private onDidChangeEmitter: vscode.EventEmitter<string | undefined>;
    public readonly onDidChange: vscode.Event<string | undefined>;
    private configPath: string | null = null;
    private workspaceRoot: string | null = null;
    private lastConfigHash: string = ''; // 上次保存的配置文件哈希值

    constructor() {
        this.aliases = new Map();
        this.onDidChangeEmitter = new vscode.EventEmitter<string | undefined>();
        this.onDidChange = this.onDidChangeEmitter.event;
        this.initConfigPath();
        // 不在构造函数中加载，延迟到外部调用
        // this.loadAliases();
    }

    /**
     * 手动加载别名（供外部调用）
     */
    public load(): void {
        // 检查配置文件是否真的改变了
        if (!this.configPath || !fs.existsSync(this.configPath)) {
            console.log('配置文件不存在，跳过加载');
            return;
        }
        
        // 计算当前配置文件的哈希值
        const content = fs.readFileSync(this.configPath, 'utf-8');
        const currentHash = crypto.createHash('md5').update(content).digest('hex');
        
        // 如果哈希值相同，说明文件内容没变，跳过加载
        if (currentHash === this.lastConfigHash) {
            console.log('配置文件内容未改变，跳过重新加载');
            return;
        }
        
        console.log('配置文件内容已改变，重新加载所有别名');
        this.loadAliases();
    }

    /**
     * 初始化配置文件路径
     */
    private initConfigPath(): void {
        const workspaceFolders = vscode.workspace.workspaceFolders;
        if (workspaceFolders && workspaceFolders.length > 0) {
            this.workspaceRoot = workspaceFolders[0].uri.fsPath;
            // 读取用户自定义路径
            const config = vscode.workspace.getConfiguration('aliasFiles');
            let userPath = config.get<string>('configPath', '.vscode/alias_config.json');
            if (!userPath || userPath.trim() === '') {
                userPath = '.vscode/alias_config.json';
            }
            // 兼容绝对路径和相对路径
            this.configPath = path.isAbsolute(userPath)
                ? userPath
                : path.join(this.workspaceRoot, userPath);
            // 确保目录存在
            const dir = path.dirname(this.configPath);
            if (!fs.existsSync(dir)) {
                fs.mkdirSync(dir, { recursive: true });
            }
        }
    }

    /**
     * 将嵌套配置展开为扁平的 Map
     */
    private flattenConfig(config: NestedConfig, basePath: string = ''): Map<string, string> {
        const result = new Map<string, string>();
        
        for (const [key, value] of Object.entries(config)) {
            // 跳过特殊的目录别名键
            if (key === '__dirAlias') {
                continue;
            }
            
            const currentPath = basePath ? path.join(basePath, key) : key;
            
            if (typeof value === 'string') {
                // 这是一个文件别名
                const fullPath = this.workspaceRoot ? path.join(this.workspaceRoot, currentPath) : currentPath;
                result.set(fullPath, value);
            } else {
                // 这是一个目录对象
                // 检查该目录本身是否有别名
                if (value.__dirAlias && typeof value.__dirAlias === 'string') {
                    const fullPath = this.workspaceRoot ? path.join(this.workspaceRoot, currentPath) : currentPath;
                    result.set(fullPath, value.__dirAlias);
                }
                // 递归处理子项
                const nested = this.flattenConfig(value, currentPath);
                nested.forEach((alias, filePath) => {
                    result.set(filePath, alias);
                });
            }
        }
        
        return result;
    }

    /**
     * 将扁平的 Map 转换为嵌套配置
     * 关键修复：确保所有路径都被正确处理，不会丢失数据
     */
    private nestConfig(aliases: Map<string, string>): NestedConfig {
        const result: NestedConfig = {};
        if (!this.workspaceRoot) {
            return result;
        }
        
        // 按路径深度排序，确保父路径先处理
        const sortedAliases = Array.from(aliases.entries()).sort((a, b) => {
            const depthA = a[0].split(path.sep).length;
            const depthB = b[0].split(path.sep).length;
            return depthA - depthB;
        });
        
        for (const [filePath, alias] of sortedAliases) {
            const relativePath = path.relative(this.workspaceRoot, filePath);
            const parts = relativePath.split(path.sep);
            let current: NestedConfig = result;
            
            // 处理路径中的所有中间目录
            for (let i = 0; i < parts.length - 1; i++) {
                const part = parts[i];
                
                if (typeof current[part] === 'string') {
                    // 中间路径节点是字符串（该目录本身有别名），转为对象并保留原别名
                    const prevAlias = current[part];
                    current[part] = { __dirAlias: prevAlias };
                } else if (typeof current[part] !== 'object') {
                    // 节点不存在或其他类型，创建新对象
                    current[part] = {};
                }
                
                current = current[part] as NestedConfig;
            }
            
            // 设置最后的文件名或目录名
            const fileName = parts[parts.length - 1];
            
            if (typeof current[fileName] === 'object' && current[fileName] !== null) {
                // 该位置已经是对象（有子文件），添加目录别名
                (current[fileName] as NestedConfig).__dirAlias = alias;
            } else {
                // 该位置是空或字符串，直接设置
                current[fileName] = alias;
            }
        }
        
        return result;
    }

    /**
     * 从配置文件中加载别名
     */
    private loadAliases(): void {
        // 每次加载都重新获取 configPath，支持动态修改
        this.initConfigPath();
        if (!this.configPath || !fs.existsSync(this.configPath)) {
            this.aliases.clear();
            this.onDidChangeEmitter.fire(undefined); // 加载时刷新所有
            return;
        }
        try {
            const content = fs.readFileSync(this.configPath, 'utf-8').trim();
            
            // 更新哈希值（加载后）
            this.lastConfigHash = crypto.createHash('md5').update(content).digest('hex');
            
            // 检查文件是否为空或损坏
            if (!content || content.length === 0) {
                console.warn('别名配置文件为空，初始化为空配置');
                this.aliases.clear();
                this.onDidChangeEmitter.fire(undefined); // 加载时刷新所有
                return;
            }
            
            const data: NestedConfig = JSON.parse(content);
            this.aliases = this.flattenConfig(data);
            this.onDidChangeEmitter.fire(undefined); // 加载时刷新所有
        } catch (error) {
            console.error('加载别名配置文件失败:', error);
            // 文件损坏时，备份并重新初始化
            if (this.configPath && error instanceof SyntaxError) {
                try {
                    const backupPath = this.configPath + '.backup.' + Date.now();
                    fs.copyFileSync(this.configPath, backupPath);
                    console.warn(`已将损坏的配置文件备份到: ${backupPath}`);
                    vscode.window.showWarningMessage(`别名配置文件损坏，已备份并重新初始化。备份位置: ${backupPath}`);
                } catch (backupError) {
                    console.error('备份失败:', backupError);
                }
            }
            // 清空并重新初始化
            this.aliases.clear();
            this.onDidChangeEmitter.fire(undefined); // 加载时刷新所有
        }
    }

    /**
     * 保存别名到配置文件（通用方法，会触发 FileSystemWatcher）
     * @param changedPath 可选，指定变更的文件路径，用于优化刷新
     */
    private async saveAliases(changedPath?: string): Promise<void> {
        if (!this.configPath) {
            return;
        }

        try {
            const nestedConfig = this.nestConfig(this.aliases);
            const content = JSON.stringify(nestedConfig, null, 2);
            
            // 使用原子写入：先写入临时文件，再重命名
            const tempPath = this.configPath + '.tmp';
            fs.writeFileSync(tempPath, content, 'utf-8');
            
            // 验证写入的 JSON 是否有效
            try {
                JSON.parse(fs.readFileSync(tempPath, 'utf-8'));
            } catch (validateError) {
                fs.unlinkSync(tempPath);
                throw new Error(`生成的配置文件 JSON 格式无效: ${validateError}`);
            }
            
            // 重命名临时文件为正式文件（原子操作）
            fs.renameSync(tempPath, this.configPath);
            
            // 刷新变更的文件
            this.onDidChangeEmitter.fire(changedPath);
        } catch (error) {
            console.error('保存别名配置文件失败:', error);
            vscode.window.showErrorMessage(`保存别名配置失败: ${error}`);
            throw error;
        }
    }

    /**
     * 保存单个文件别名（内部调用，保存后更新哈希值）
     * 这个方法专门用于用户通过命令修改别名，避免循环加载
     * @param changedPath 变更的文件路径
     */
    private async saveAliasInternal(changedPath: string): Promise<void> {
        if (!this.configPath) {
            return;
        }

        try {
            const nestedConfig = this.nestConfig(this.aliases);
            const content = JSON.stringify(nestedConfig, null, 2);
            
            // 使用原子写入：先写入临时文件，再重命名
            const tempPath = this.configPath + '.tmp';
            fs.writeFileSync(tempPath, content, 'utf-8');
            
            // 验证写入的 JSON 是否有效
            try {
                JSON.parse(fs.readFileSync(tempPath, 'utf-8'));
            } catch (validateError) {
                fs.unlinkSync(tempPath);
                throw new Error(`生成的配置文件 JSON 格式无效: ${validateError}`);
            }
            
            // 重命名临时文件为正式文件（原子操作）
            fs.renameSync(tempPath, this.configPath);
            
            // 关键：保存后立即更新哈希值，这样 FileSystemWatcher 触发时会发现内容未改变
            this.lastConfigHash = crypto.createHash('md5').update(content).digest('hex');
            console.log('内部保存完成，已更新配置哈希值');
            
            // 刷新变更的文件
            this.onDidChangeEmitter.fire(changedPath);
        } catch (error) {
            console.error('保存别名配置文件失败:', error);
            vscode.window.showErrorMessage(`保存别名配置失败: ${error}`);
            throw error;
        }
    }

    /**
     * 设置文件别名
     */
    async setAlias(filePath: string, alias: string): Promise<void> {
        this.aliases.set(filePath, alias);
        await this.saveAliasInternal(filePath); // 使用内部保存方法，不触发全局重新加载
    }

    /**
     * 获取文件别名
     */
    getAlias(filePath: string): string | undefined {
        return this.aliases.get(filePath);
    }

    /**
     * 删除文件别名
     */
    async removeAlias(filePath: string): Promise<void> {
        this.aliases.delete(filePath);
        await this.saveAliasInternal(filePath); // 使用内部保存方法，不触发全局重新加载
    }

    /**
     * 获取所有别名
     */
    getAllAliases(): Map<string, string> {
        return new Map(this.aliases);
    }

    /**
     * 检查文件是否有别名
     */
    hasAlias(filePath: string): boolean {
        return this.aliases.has(filePath);
    }

    /**
     * 清除所有别名
     */
    async clearAll(): Promise<void> {
        this.aliases.clear();
        await this.saveAliases(undefined); // 清除所有时刷新所有文件
    }

    /**
     * 销毁
     */
    dispose(): void {
        this.onDidChangeEmitter.dispose();
    }
}
