import { describe, expect, it } from 'vitest';
import { Setting } from 'obsidian';
import { App } from 'obsidian-test-mocks/obsidian';
import {
	PRO_BRAT_CTA_TEXT,
	PRO_MONTHLY_CHECKOUT_URL,
	PRO_SPONSOR_CHECKOUT_URL,
	PRO_VALUE_ACTIVATION_NOTE,
	PRO_VALUE_CTA_TEXT,
	PRO_VALUE_HEADLINE,
	PRO_VALUE_MONTHLY_CTA_TEXT,
	PRO_VALUE_PRIMARY_CTA_TEXT,
} from '../src/license/github-obsidian';
import ShortcutsBridgePlugin from '../src/main';
import { ShortcutsBridgeSettingTab } from '../src/settings';
import manifest from '../manifest.json';

function fakePro(active: boolean) {
	return {
		isPro: () => active,
		hasToken: () => active,
		isChecking: () => false,
		getState: () => ({ status: active ? 'pro' : 'signed-out', lastAttemptAt: 0 }),
		onChange: () => () => undefined,
	};
}

describe('ProValueCard in settings', () => {
	it('renders the upgraded Pro value card when free and hides it when Pro', () => {
		const app = App.createConfigured__({ files: { 'a.md': '' } });
		const plugin = new ShortcutsBridgePlugin(app as never, manifest as never);
		const tab = new ShortcutsBridgeSettingTab(app as never, plugin);
		const row = tab.getSettingDefinitions().find((item) => 'name' in item && item.name === 'Pro catalog value');
		expect(row).toBeDefined();
		if (!row || !('render' in row) || !row.render || !('visible' in row) || !row.visible) throw new Error('Missing Pro value card row');
		expect(row.visible()).toBe(true);
		const setting = new Setting(document.createElement('div'));
		row.render(setting, {} as never);
		expect(setting.settingEl.textContent).toContain(PRO_VALUE_HEADLINE);
		expect(setting.settingEl.textContent).toContain(PRO_VALUE_ACTIVATION_NOTE);

		const primaryCta = setting.settingEl.querySelector<HTMLAnchorElement>('a.pf-pro-value-card-cta-primary');
		expect(primaryCta?.getAttribute('href')).toBe(PRO_SPONSOR_CHECKOUT_URL);
		expect(primaryCta?.getAttribute('href')).toContain('tier_id=690565');
		expect(primaryCta?.getAttribute('href')).toContain('frequency=one-time');
		expect(primaryCta?.textContent).toBe(PRO_VALUE_PRIMARY_CTA_TEXT);
		expect(primaryCta?.getAttribute('aria-label')).toContain('$29');
		expect(primaryCta?.getAttribute('aria-label')?.toLowerCase()).toContain('lifetime');

		const monthlyCta = setting.settingEl.querySelector<HTMLAnchorElement>('a.pf-pro-value-card-cta-monthly');
		expect(monthlyCta?.getAttribute('href')).toBe(PRO_MONTHLY_CHECKOUT_URL);
		expect(monthlyCta?.getAttribute('href')).toContain('tier_id=690564');
		expect(monthlyCta?.getAttribute('href')).toContain('frequency=recurring');
		expect(monthlyCta?.textContent).toBe(PRO_VALUE_MONTHLY_CTA_TEXT);
		expect(monthlyCta?.getAttribute('aria-label')).toContain('$9');
		expect(monthlyCta?.getAttribute('aria-label')?.toLowerCase()).toContain('monthly');

		const compareLink = setting.settingEl.querySelector<HTMLAnchorElement>('a.pf-pro-value-card-cta');
		expect(compareLink?.getAttribute('href')).toBe('https://notemods.com/pro/go?p=shortcuts-bridge&s=settings');
		expect(compareLink?.textContent).toBe(PRO_VALUE_CTA_TEXT);

		const bratLink = setting.settingEl.querySelector<HTMLAnchorElement>('a.pf-pro-value-card-brat');
		expect(bratLink?.textContent).toBe(PRO_BRAT_CTA_TEXT);

		const features = setting.settingEl.querySelectorAll('ul.pf-pro-value-card-features li');
		expect(features.length).toBe(3);

		plugin.pro = fakePro(true) as never;
		expect(row.visible()).toBe(false);
	});
});
