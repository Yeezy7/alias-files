
import * as vscode from 'vscode';
import { FileAliasStorage } from './fileAliasStorage';

import { FileDecorationProvider } from './fileDecorationProvider';

export function activate(context: vscode.ExtensionContext) {
	console.log('文件别名插件已激活！');

	// 初始化存储
	const storage = new FileAliasStorage();

	// 注册文件装饰器（显示小徽章标记）
	const decorationProvider = new FileDecorationProvider(storage);
	context.subscriptions.push(
		vscode.window.registerFileDecorationProvider(decorationProvider)
	);

	// 在装饰器注册后再加载配置，确保事件监听已设置
	storage.load();

	// 监听配置文件变化，自动重新加载
	const configWatcher = vscode.workspace.createFileSystemWatcher('**/*alias_config.json');
	context.subscriptions.push(
		configWatcher.onDidChange(() => {
			storage.load();
		}),
		configWatcher.onDidCreate(() => {
			storage.load();
		}),
		configWatcher
	);

	// 监听文件删除事件，自动移除别名
	context.subscriptions.push(
		vscode.workspace.onDidDeleteFiles(async (event) => {
			for (const file of event.files) {
				if (storage.hasAlias(file.fsPath)) {
					await storage.removeAlias(file.fsPath);
				}
			}
		})
	);

	// 监听配置变化，重新刷新装饰
	context.subscriptions.push(
		vscode.workspace.onDidChangeConfiguration(e => {
			if (e.affectsConfiguration('aliasFiles.maxDisplayLength') ||
			    e.affectsConfiguration('aliasFiles.mergeGitStatus')) {
				decorationProvider.refresh();
			}
		})
	);

	// 命令：添加/编辑文件别名
	const addAliasCommand = vscode.commands.registerCommand('alias-files.addAlias', async (uri?: vscode.Uri) => {
		// 获取目标文件
		let targetUri = uri;
		if (!targetUri) {
			const editor = vscode.window.activeTextEditor;
			if (editor) {
				targetUri = editor.document.uri;
			}
		}

		if (!targetUri) {
			vscode.window.showErrorMessage('请先选择或打开一个文件');
			return;
		}

		const filePath = targetUri.fsPath;
		const currentAlias = storage.getAlias(filePath);

		// 直接显示输入框让用户输入别名
		const alias = await vscode.window.showInputBox({
			prompt: '请输入文件别名/备注（留空删除别名）',
			placeHolder: '例如：核心配置文件、重要、待修复',
			value: currentAlias || '',
			title: '编辑文件别名'
		});

		if (alias !== undefined) {
			if (alias.trim().length === 0) {
				await storage.removeAlias(filePath);
				vscode.window.showInformationMessage('已删除该文件别名');
			} else {
				await storage.setAlias(filePath, alias.trim());
			}
		}
	});

	// 命令：清除所有别名
	const clearAllCommand = vscode.commands.registerCommand('alias-files.clearAll', async () => {
		const confirm = await vscode.window.showWarningMessage(
			'确定要清除所有文件别名吗？此操作不可撤销！',
			'确定',
			'取消'
		);

		if (confirm === '确定') {
			await storage.clearAll();
			vscode.window.showInformationMessage('已清除所有文件别名');
		}
	});

	context.subscriptions.push(
		addAliasCommand,
		clearAllCommand,
		storage,
		decorationProvider
	);
}

export function deactivate() {}
