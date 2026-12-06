import { describe, expect, it, vi } from 'vitest';
import { App } from 'obsidian-test-mocks/obsidian';
import ShortcutsBridgePlugin from '../src/main';
import { ShortcutButton } from '../src/block';
import { ShortcutPicker } from '../src/picker';
import { bindPro, resetPro } from '../src/pro';
import { DEFAULT_SETTINGS, normalizeSettings } from '../src/settings';
import { appendText, encodeParam, matchFolderRule, normalizePending, parseBlock, parseCallback, parseFavourites, parseFolderRules } from '../src/shortcut';
import manifest from '../manifest.json';

describe('ShortcutsBridgePlugin', () => {
	it('loads with default settings against an in-memory vault', async () => {
		const app = App.createConfigured__({ files: { 'notes/a.md': '# Hello world' } });
		const plugin = new ShortcutsBridgePlugin(app as never, manifest as never);
		await plugin.loadSettings();
		expect(plugin.settings).toEqual(DEFAULT_SETTINGS);
	});

	it('repairs bad saved settings', () => {
		expect(normalizeSettings({ maxChars: 'x' as never, defaultInput: 'everything' as never, favourites: 5 as never })).toEqual(DEFAULT_SETTINGS);
		expect(normalizeSettings(null)).toEqual(DEFAULT_SETTINGS);
		expect(normalizeSettings({ maxChars: 5 }).maxChars).toBe(1000);
		expect(normalizeSettings({ maxChars: 1e9 }).maxChars).toBe(100000);
	});

	it('drops bad pending requests from saved data', () => {
		const good = { id: 'abc12345', path: 'a.md', output: 'cursor', shortcut: 'S', created: 1 };
		const s = normalizeSettings({ pending: [good, { id: 'x' }, null] as never });
		expect(s.pending).toEqual([good]);
	});

	it('does not send anything on Windows and shows the reason', async () => {
		const app = App.createConfigured__({ files: { 'notes/a.md': '# Hello world' } });
		const plugin = new ShortcutsBridgePlugin(app as never, manifest as never);
		await plugin.loadSettings();
		plugin.platformOverride = { isIosApp: false, isAndroidApp: false, isDesktopApp: true, isMacOS: false, isWin: true, isLinux: false, isTablet: false };
		const open = vi.fn();
		vi.stubGlobal('window', { open });
		const sent = await plugin.runFavourite({ name: 'Summarise', input: 'none', output: 'none', label: '' }, { file: null, editor: null });
		vi.unstubAllGlobals();
		expect(sent).toBeNull();
		expect(open).not.toHaveBeenCalled();
	});
});

describe('encodeParam', () => {
	it('replaces a lone surrogate with U+FFFD instead of throwing', () => {
		expect(encodeParam('a\ud800b')).toBe('a%EF%BF%BDb');
		expect(encodeParam('a\udc00b')).toBe('a%EF%BF%BDb');
	});
});

describe('edge-case hardening', () => {
	it('strips UTF-8 BOM and handles CRLF/CR in favourites, folder rules, and shortcut blocks', () => {
		const favs = parseFavourites('\uFEFF# comment\r\nSummarise | selection | cursor\rTranslate | note');
		expect(favs.problems).toEqual([]);
		expect(favs.items).toHaveLength(2);
		expect(favs.items[0]?.name).toBe('Summarise');
		expect(favs.items[1]?.name).toBe('Translate');

		const rules = parseFolderRules('\uFEFFProjects\\Sub | Summarise | note\r\n/ | Fallback | title');
		expect(rules.problems).toEqual([]);
		expect(rules.items[0]?.folder).toBe('Projects/Sub');

		const block = parseBlock('\uFEFFname: Summarise\r\ninput: note\routput: append');
		expect(block.ok).toBe(true);
		if (block.ok) {
			expect(block.favourite.name).toBe('Summarise');
			expect(block.favourite.output).toBe('append');
		}
	});

	it('matches folder rules against Windows backslashes and leading slashes', () => {
		const rules = parseFolderRules('Projects/Work | WorkShortcut | note\n/ | RootShortcut | title').items;
		expect(matchFolderRule(rules, 'Projects\\Work\\Plan.md')?.name).toBe('WorkShortcut');
		expect(matchFolderRule(rules, '/Projects//Work/Plan.md')?.name).toBe('WorkShortcut');
	});

	it('drops pending entries with NaN, Infinity, or negative timestamps', () => {
		const base = { id: 'abc12345', path: 'a.md', output: 'cursor', shortcut: 'S' };
		const list = normalizePending([
			{ ...base, created: Number.NaN },
			{ ...base, id: 'def67890', created: Number.POSITIVE_INFINITY },
			{ ...base, id: 'ghi12345', created: -5 },
			{ ...base, id: 'jkl67890', created: 1000 },
		]);
		expect(list).toHaveLength(1);
		expect(list[0]?.id).toBe('jkl67890');
	});

	it('normalizes trailing CRLF in appendText', () => {
		expect(appendText('line1\n', 'line2\r\n\r\n')).toBe('line1\nline2\n');
		expect(appendText('', 'a\r\nb\r\n')).toBe('a\nb\n');
	});

	it('handles null or malformed callback params safely', () => {
		expect(parseCallback(null as never).kind).toBe('invalid');
		expect(parseCallback({ id: 123 as never, status: 'success' } as never).kind).toBe('invalid');
		expect(parseCallback({ id: 'abc12345', status: 'error', errorMessage: null as never } as never)).toEqual({
			kind: 'error',
			id: 'abc12345',
			message: '',
		});
	});

	it('repairs primitive or array saved settings and clears state on onunload', () => {
		expect(normalizeSettings([] as never)).toEqual(DEFAULT_SETTINGS);
		expect(normalizeSettings('corrupt' as never)).toEqual(DEFAULT_SETTINGS);

		const app = App.createConfigured__({ files: {} });
		const plugin = new ShortcutsBridgePlugin(app as never, manifest as never);
		plugin.pro = { isPro: () => true } as never;
		plugin.onunload();
		expect(plugin.pro).toBeNull();
	});

	it('renders accessible shortcut buttons, alert roles for invalid blocks, and deduplicates trimmed picker matches', () => {
		const badEl = document.createElement('div');
		const badBlock = new ShortcutButton(badEl, 'input: note', 'a.md', () => undefined);
		badBlock.draw();
		expect(badEl.querySelector('.shortcuts-bridge-problem')?.getAttribute('role')).toBe('alert');

		bindPro({ isPro: () => true, onChange: () => () => undefined } as never);
		try {
			const goodEl = document.createElement('div');
			const goodBlock = new ShortcutButton(goodEl, 'name: Summarise\ninput: note\noutput: append', 'a.md', () => undefined);
			goodBlock.draw();
			const btn = goodEl.querySelector('button');
			expect(btn?.getAttribute('type')).toBe('button');
			expect(btn?.getAttribute('aria-label')).toBe('Run shortcut "Summarise" (input: note, output: append)');
			expect(btn?.querySelector('.shortcuts-bridge-icon')?.getAttribute('aria-hidden')).toBe('true');
		} finally {
			resetPro();
		}

		const app = App.createConfigured__({ files: {} });
		const picker = new ShortcutPicker(app as never, [{ name: ' Summarise ', input: 'note', output: 'none', label: 'Sum' }], 'selection', () => undefined);
		expect(picker.emptyStateText).toContain('Type any Apple Shortcut name');
		expect(picker.getSuggestions('summarise')).toHaveLength(1);
		expect(picker.getSuggestions(undefined as never)).toHaveLength(1);

		const rowEl = document.createElement('div');
		picker.renderSuggestion({ name: 'Summarise', input: 'note', output: 'append', label: 'Sum' }, rowEl);
		expect(rowEl.getAttribute('aria-label')).toBe('Sum, Summarise (input: note, output: append)');
	});

	it('announces locked shortcut blocks with polite live status and clears DOM on unload', () => {
		const el = document.createElement('div');
		const block = new ShortcutButton(el, 'name: Summarise\ninput: note', 'a.md', () => undefined);
		block.draw();
		const proEl = el.querySelector('.shortcuts-bridge-pro');
		expect(proEl?.getAttribute('role')).toBe('status');
		expect(proEl?.getAttribute('aria-live')).toBe('polite');
		block.onunload();
		expect(el.childElementCount).toBe(0);
	});

	it('handles unreadable note files safely without throwing and removes favourite commands on unload', async () => {
		const app = App.createConfigured__({ files: { 'notes/a.md': '# Hello' } });
		const file = app.vault.getFileByPath('notes/a.md');
		vi.spyOn(app.vault, 'cachedRead').mockRejectedValueOnce(new Error('disk error'));
		const plugin = new ShortcutsBridgePlugin(app as never, manifest as never);
		await plugin.loadSettings();
		plugin.platformOverride = { isIosApp: false, isAndroidApp: false, isDesktopApp: true, isMacOS: true, isWin: false, isLinux: false, isTablet: false };
		const result = await plugin.runFavourite({ name: 'Summarise', input: 'note', output: 'none', label: '' }, { file: file as never, editor: null });
		expect(result).toBeNull();

		const removeSpy = vi.spyOn(plugin, 'removeCommand');
		plugin.settings.favourites = 'Summarise | note';
		plugin.refreshFavouriteCommands(false);
		plugin.onunload();
		expect(removeSpy).toHaveBeenCalledTimes(1);
	});

	it('copies a shortcuts:// URL to the clipboard without launching Shortcuts, even on Windows', async () => {
		const app = App.createConfigured__({ files: { 'notes/plan.md': 'Ship v1.3' } });
		const file = app.vault.getFileByPath('notes/plan.md');
		const plugin = new ShortcutsBridgePlugin(app as never, manifest as never);
		await plugin.loadSettings();
		plugin.platformOverride = { isIosApp: false, isAndroidApp: false, isDesktopApp: true, isMacOS: false, isWin: true, isLinux: false, isTablet: false };

		const writeText = vi.fn().mockResolvedValue(undefined);
		Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });

		const url = await plugin.copyShortcutUrl(
			{ name: 'Summarise', input: 'note', output: 'cursor', label: '' },
			{ file: file as never, editor: null },
		);
		expect(url).toBe('shortcuts://run-shortcut?name=Summarise&input=text&text=Ship%20v1.3');
		expect(writeText).toHaveBeenCalledWith(url);
		expect(plugin.settings.pending).toEqual([]);
	});

	it('refuses to copy a shortcut URL when the name is invalid, note is missing, or text exceeds maxChars', async () => {
		const app = App.createConfigured__({ files: { 'notes/long.md': 'x'.repeat(1200) } });
		const file = app.vault.getFileByPath('notes/long.md');
		const plugin = new ShortcutsBridgePlugin(app as never, manifest as never);
		await plugin.loadSettings();
		plugin.settings.maxChars = 1000;

		const writeText = vi.fn().mockResolvedValue(undefined);
		Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });

		expect(await plugin.copyShortcutUrl({ name: '   ', input: 'none', output: 'none', label: '' }, { file: null, editor: null })).toBeNull();
		expect(await plugin.copyShortcutUrl({ name: 'Summarise', input: 'note', output: 'none', label: '' }, { file: null, editor: null })).toBeNull();
		expect(await plugin.copyShortcutUrl({ name: 'Summarise', input: 'note', output: 'none', label: '' }, { file: file as never, editor: null })).toBeNull();
		expect(writeText).not.toHaveBeenCalled();
	});
});
