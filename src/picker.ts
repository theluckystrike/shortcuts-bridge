import { SuggestModal, type App } from 'obsidian';
import type { Favourite } from './shortcut';

/** The "Run a shortcut" list: the favourites, then the typed text as a shortcut name. */
export class ShortcutPicker extends SuggestModal<Favourite> {
	constructor(
		app: App,
		private readonly favourites: Favourite[],
		private readonly typedInput: Favourite['input'],
		private readonly onPick: (f: Favourite) => void,
	) {
		super(app);
		this.setPlaceholder('Pick a favourite or type the name of a shortcut');
		this.emptyStateText = 'Type any Apple Shortcut name to run it, or add favourites in settings.';
	}

	getSuggestions(query: string): Favourite[] {
		const typed = (query ?? '').trim();
		const q = typed.toLowerCase();
		const hits = this.favourites.filter((f) => `${f.label} ${f.name}`.toLowerCase().includes(q));
		if (typed !== '' && !this.favourites.some((f) => f.name.trim().toLowerCase() === q)) {
			hits.push({ name: typed, input: this.typedInput, output: 'none', label: '' });
		}
		return hits;
	}

	renderSuggestion(f: Favourite, el: HTMLElement): void {
		const heading = f.label || f.name;
		const out = f.output === 'none' ? '' : `, output: ${f.output}`;
		const meta = `${f.name} (input: ${f.input}${out})`;
		el.setAttribute('aria-label', `${heading}, ${meta}`);
		el.createDiv({ text: heading });
		el.createEl('small', { text: meta });
	}

	onChooseSuggestion(f: Favourite): void {
		this.onPick(f);
	}
}
