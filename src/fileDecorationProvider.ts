import * as vscode from 'vscode';
import { FileAliasStorage } from './fileAliasStorage';

// 禁用 FileDecoration 的长度验证，允许显示长文本
// @ts-ignore
vscode.FileDecoration.validate = function(decoration: vscode.FileDecoration): void {
    // 跳过 badge 长度验证
    // 原始验证会限制 badge 只能是 1-2 个字符
    // 我们禁用这个验证以显示完整的别名文本
};

/**
 * 文件装饰提供器 - 在资源管理器中显示文件别名
 */
export class FileDecorationProvider implements vscode.FileDecorationProvider {
    private _onDidChangeFileDecorations: vscode.EventEmitter<vscode.Uri | vscode.Uri[] | undefined> = 
        new vscode.EventEmitter<vscode.Uri | vscode.Uri[] | undefined>();
    readonly onDidChangeFileDecorations: vscode.Event<vscode.Uri | vscode.Uri[] | undefined> = 
        this._onDidChangeFileDecorations.event;

    constructor(private storage: FileAliasStorage) {
        // 当存储变化时，只刷新变更的文件
        storage.onDidChange((changedPath) => {
            if (changedPath) {
                // 只刷新特定文件
                this._onDidChangeFileDecorations.fire(vscode.Uri.file(changedPath));
            } else {
                // 刷新所有文件（用于批量操作如 clearAll）
                this._onDidChangeFileDecorations.fire(undefined);
            }
        });
    }

    /**
     * 手动刷新所有文件装饰
     */
    refresh(): void {
        this._onDidChangeFileDecorations.fire(undefined);
    }

    /**
     * 刷新单个文件的装饰
     */
    refreshFile(uri: vscode.Uri): void {
        this._onDidChangeFileDecorations.fire(uri);
    }

    provideFileDecoration(uri: vscode.Uri, token: vscode.CancellationToken): vscode.FileDecoration | undefined {
        const alias = this.storage.getAlias(uri.fsPath);
        if (!alias) { 
            return undefined; 
        }

        // 应用最大显示长度限制
        let displayAlias = alias;
        const config = vscode.workspace.getConfiguration('aliasFiles');
        const maxLength = config.get<number>('maxDisplayLength', 0);
        if (maxLength > 0 && displayAlias.length > maxLength) {
            displayAlias = displayAlias.substring(0, maxLength);
        }

        return new vscode.FileDecoration(
            displayAlias,
            alias,
            undefined
        );
    }

    dispose(): void {
        this._onDidChangeFileDecorations.dispose();
    }
}
