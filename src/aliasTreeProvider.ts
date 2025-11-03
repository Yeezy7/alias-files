import * as vscode from 'vscode';
import * as path from 'path';
import { FileAliasStorage } from './fileAliasStorage';

/**
 * 别名文件树项
 */
class AliasTreeItem extends vscode.TreeItem {
    constructor(
        public readonly filePath: string,
        public readonly alias: string,
        public readonly collapsibleState: vscode.TreeItemCollapsibleState
    ) {
        super(alias, collapsibleState);
        
        this.tooltip = `${alias}\n${filePath}`;
        this.description = path.basename(filePath);
        this.resourceUri = vscode.Uri.file(filePath);
        this.contextValue = 'aliasFile';
        
        // 设置命令：点击时打开文件
        this.command = {
            command: 'vscode.open',
            title: 'Open File',
            arguments: [vscode.Uri.file(filePath)]
        };
    }
}

/**
 * 别名列表树数据提供器
 */
export class AliasTreeProvider implements vscode.TreeDataProvider<AliasTreeItem> {
    private _onDidChangeTreeData: vscode.EventEmitter<AliasTreeItem | undefined | null | void> = 
        new vscode.EventEmitter<AliasTreeItem | undefined | null | void>();
    readonly onDidChangeTreeData: vscode.Event<AliasTreeItem | undefined | null | void> = 
        this._onDidChangeTreeData.event;

    constructor(private storage: FileAliasStorage) {
        // 当存储变化时，刷新树视图（树视图总是需要全量刷新）
        storage.onDidChange(() => {
            this.refresh();
        });
    }

    refresh(): void {
        this._onDidChangeTreeData.fire();
    }

    getTreeItem(element: AliasTreeItem): vscode.TreeItem {
        return element;
    }

    getChildren(element?: AliasTreeItem): Thenable<AliasTreeItem[]> {
        if (element) {
            return Promise.resolve([]);
        }

        const aliases = this.storage.getAllAliases();
        const items: AliasTreeItem[] = [];

        aliases.forEach((alias, filePath) => {
            items.push(new AliasTreeItem(
                filePath,
                alias,
                vscode.TreeItemCollapsibleState.None
            ));
        });

        // 按别名排序
        items.sort((a, b) => a.alias.localeCompare(b.alias));

        return Promise.resolve(items);
    }

    dispose(): void {
        this._onDidChangeTreeData.dispose();
    }
}
