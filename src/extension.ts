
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

		// 定义常用模板
		interface AliasTemplate {
			label: string;
			description: string;
			value: string;
		}

		const templates: AliasTemplate[] = [
			{ label: '$(edit) 自定义...', description: '输入自定义别名', value: '__custom__' },
			{ label: '$(gear) 配置文件', description: '标记为配置文件', value: '配置文件' },
			{ label: '$(file-text) 文档', description: '标记为文档', value: '文档' },
			{ label: '$(star) 重要', description: '标记为重要文件', value: '重要' },
			{ label: '$(bug) 待修复', description: '标记为待修复', value: '待修复' },
			{ label: '$(beaker) 测试文件', description: '标记为测试文件', value: '测试文件' },
			{ label: '$(lock) 私密', description: '标记为私密文件', value: '私密' },
			{ label: '$(trash) 待删除', description: '标记为待删除', value: '待删除' },
			{ label: '$(rocket) 核心', description: '标记为核心文件', value: '核心' },
			{ label: '$(note) 临时', description: '标记为临时文件', value: '临时' }
		];

		// 显示模板选择
		const selected = await vscode.window.showQuickPick(templates, {
			placeHolder: currentAlias ? `当前别名: ${currentAlias}` : '选择别名模板或自定义',
			title: '文件别名'
		});

		if (!selected) {
			return;
		}

		let alias: string | undefined;

		if (selected.value === '__custom__') {
			// 自定义输入
			alias = await vscode.window.showInputBox({
				prompt: '请输入文件别名/备注（留空删除别名）',
				placeHolder: '例如：核心配置文件',
				value: currentAlias || ''
			});
		} else {
			// 使用模板，但允许编辑
			alias = await vscode.window.showInputBox({
				prompt: '使用模板或修改别名（留空删除别名）',
				placeHolder: '例如：核心配置文件',
				value: selected.value
			});
		}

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
