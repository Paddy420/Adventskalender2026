import { GoogleGenAI } from '@google/genai';
import { CATEGORIES, DEFAULT_CATEGORY, guessCategory, isCategory } from '#lib/categories.ts';
import type { ParsedItem, Recipe, RecipeIngredient } from '#lib/types.ts';

const apiKey = process.env.GEMINI_API_KEY?.trim();
const MODEL = process.env.GEMINI_MODEL?.trim() || 'gemini-3.8-flash';

const client = apiKey ? new GoogleGenAI({ apiKey }) : null;

export const aiEnabled = () => !!client;
export const aiModel = () => MODEL;
export const getAiClient = () => client;

const categoryList = CATEGORIES.map((c) => `${c.id} (${c.label})`).join(', ');

const itemsSchema = {
	type: 'object',
	properties: {
		items: {
			type: 'array',
			items: {
				type: 'object',
				properties: {
					name: { type: 'string', description: 'Artikelname, kurz, deutsch, Singular/übliche Form, großgeschrieben' },
					qty: { type: 'string', description: 'Menge falls genannt, z.B. "2", "500 g", sonst leer' },
					category: { type: 'string', enum: CATEGORIES.map((c) => c.id) }
				},
				required: ['name', 'category']
			}
		}
	},
	required: ['items']
};

const EXTRACT_PROMPT = `Du hilfst bei einer gemeinsamen Einkaufsliste eines Haushalts.
Extrahiere aus der Eingabe alle Dinge, die eingekauft werden müssen.
Beispiele: "Ich habe gerade die letzte Packung Nudeln angebrochen" → Nudeln. "Im Kühlschrank fehlt Goudakäse" → Goudakäse.
Ignoriere Füllwörter und alles, was kein Einkaufsartikel ist. Erfinde nichts.
Ordne jedem Artikel eine Warengruppe zu: ${categoryList}.
Wenn nichts Einkaufbares enthalten ist, gib eine leere Liste zurück.`;

function clean(items: unknown): ParsedItem[] {
	if (!Array.isArray(items)) return [];
	return items
		.filter((i) => i && typeof i.name === 'string' && i.name.trim())
		.map((i) => ({
			name: String(i.name).trim().slice(0, 80),
			qty: typeof i.qty === 'string' ? i.qty.trim().slice(0, 30) : '',
			category: isCategory(i.category) ? i.category : undefined
		}));
}

async function extract(parts: object[]): Promise<ParsedItem[]> {
	if (!client) throw new Error('KI ist nicht konfiguriert');
	const res = await client.models.generateContent({
		model: MODEL,
		contents: [{ role: 'user', parts }],
		config: {
			systemInstruction: EXTRACT_PROMPT,
			responseMimeType: 'application/json',
			responseJsonSchema: itemsSchema,
			temperature: 0
		}
	});
	const parsed = JSON.parse(res.text ?? '{}');
	return clean(parsed.items);
}

export function extractFromAudio(audio: Buffer, mimeType: string) {
	return extract([{ inlineData: { mimeType, data: audio.toString('base64') } }]);
}

export function extractFromText(text: string) {
	return extract([{ text: `Eingabe: ${text}` }]);
}

export async function categorize(names: string[]): Promise<Record<string, string>> {
	if (!client || names.length === 0) return {};
	const res = await client.models.generateContent({
		model: MODEL,
		contents: [
			{
				role: 'user',
				parts: [
					{
						text: `Artikel:\n${names.map((n) => `- ${n}`).join('\n')}`
					}
				]
			}
		],
		config: {
			systemInstruction: `Ordne diese Einkaufsartikel jeweils einer Supermarkt-Warengruppe zu. Gruppen: ${categoryList}.`,
			responseMimeType: 'application/json',
			temperature: 0,
			responseJsonSchema: {
				type: 'object',
				properties: {
					items: {
						type: 'array',
						items: {
							type: 'object',
							properties: {
								name: { type: 'string' },
								category: { type: 'string', enum: CATEGORIES.map((c) => c.id) }
							},
							required: ['name', 'category']
						}
					}
				},
				required: ['items']
			}
		}
	});
	const out: Record<string, string> = {};
	for (const i of JSON.parse(res.text ?? '{}').items ?? []) {
		if (typeof i?.name === 'string' && isCategory(i.category)) out[i.name] = i.category;
	}
	return out;
}

const recipeSchema = {
	type: 'object',
	properties: {
		title: { type: 'string', description: 'Titel des Rezepts auf Deutsch' },
		description: { type: 'string', description: 'Kurze Beschreibung oder leer' },
		servings: { type: 'integer', description: 'Anzahl der Portionen (Standard 4)' },
		prepTimeMinutes: { type: 'integer', description: 'Zubereitungszeit in Minuten falls bekannt' },
		ingredients: {
			type: 'array',
			items: {
				type: 'object',
				properties: {
					name: { type: 'string', description: 'Zutat (deutsch, übliche Form, z.B. "Spaghetti", "Knoblauch")' },
					qty: { type: 'string', description: 'Menge inkl. Einheit z.B. "400 g", "2 Stück", sonst leer' },
					category: { type: 'string', enum: CATEGORIES.map((c) => c.id) }
				},
				required: ['name', 'category']
			}
		},
		instructions: {
			type: 'array',
			items: { type: 'string' },
			description: 'Klare Zubereitungsschritte auf Deutsch'
		},
		tags: {
			type: 'array',
			items: { type: 'string' },
			description: 'Passende Schlagwörter in Kleinschreibung, z.B. "schnell", "vegetarisch", "pasta"'
		}
	},
	required: ['title', 'ingredients', 'instructions']
};

export async function extractRecipe(
	parts: { text?: string; inlineData?: { mimeType: string; data: string } }[],
	sourceUrl = ''
): Promise<Partial<Recipe>> {
	if (!client) throw new Error('KI ist nicht konfiguriert');
	const res = await client.models.generateContent({
		model: MODEL,
		contents: [
			{
				role: 'user',
				parts
			}
		],
		config: {
			systemInstruction: `Analysiere die Eingabe (Text, Webseite, ein oder mehrere Fotos/Screenshots eines Rezepts oder gesprochene Sprache). Falls mehrere Bilder übergeben wurden, füge alle Informationen (z.B. Zutatenliste auf einem Screenshot, Zubereitungsschritte auf einem weiteren Screenshot) zu einem einzigen vollständigen deutschsprachigen Kochrezept zusammen. Ordne jeder Zutat eine passende Supermarkt-Warengruppe zu (${categoryList}).`,
			responseMimeType: 'application/json',
			responseJsonSchema: recipeSchema,
			temperature: 0.1
		}
	});

	const parsed = JSON.parse(res.text ?? '{}');
	const ingredients: RecipeIngredient[] = Array.isArray(parsed.ingredients)
		? parsed.ingredients
				.map((i: Record<string, unknown>) => {
					const name = String(i?.name ?? '').trim().slice(0, 80);
					const qty = String(i?.qty ?? '').trim().slice(0, 30);
					const cat = isCategory(i?.category) ? i.category : guessCategory(name) ?? DEFAULT_CATEGORY;
					return { name, qty, category: cat };
				})
				.filter((i: RecipeIngredient) => i.name.length > 0)
		: [];

	const instructions: string[] = Array.isArray(parsed.instructions)
		? parsed.instructions.map((s: unknown) => String(s ?? '').trim()).filter(Boolean)
		: [];

	const tags: string[] = Array.isArray(parsed.tags)
		? parsed.tags.map((t: unknown) => String(t ?? '').trim().toLowerCase()).filter(Boolean)
		: [];

	return {
		title: String(parsed.title ?? '').trim().slice(0, 150) || 'Rezept',
		description: String(parsed.description ?? '').trim().slice(0, 1000),
		servings: Math.max(1, Number(parsed.servings) || 4),
		prepTimeMinutes: Number(parsed.prepTimeMinutes) > 0 ? Number(parsed.prepTimeMinutes) : null,
		ingredients,
		instructions,
		tags,
		sourceUrl
	};
}

// ----------------- Aufgaben-Parsing -----------------

export interface ParsedTaskResult {
	title: string;
	categoryHint: string;
	dueDate: string | null;
	assignedToName: string | null;
	recurrence: {
		type: 'once' | 'sliding' | 'fixed' | 'seasonal';
		interval?: number | null;
		unit?: 'days' | 'weeks' | 'months' | 'years' | null;
		month?: number | null;
		day?: number | null;
	};
	notes: string;
}

const taskSchema = {
	type: 'object',
	properties: {
		task: {
			type: 'object',
			properties: {
				title: { type: 'string', description: 'Prägnanter Titel der Aufgabe ohne Zeitangaben oder Füllwörter' },
				categoryHint: { type: 'string', description: 'Passende Kategorie wie Haus & Haushalt, Garten, Auto, Finanzen & Papierkram, Allgemein' },
				dueDate: { type: 'string', nullable: true, description: 'Fälligkeitsdatum im Format YYYY-MM-DD berechnet anhand des heutigen Datums, oder null' },
				assignedToName: { type: 'string', nullable: true, description: 'Name der zugewiesenen Person oder null' },
				recurrence: {
					type: 'object',
					properties: {
						type: { type: 'string', enum: ['once', 'sliding', 'fixed', 'seasonal'] },
						interval: { type: 'integer', nullable: true, description: 'Intervall z.B. 1, 2 oder null' },
						unit: { type: 'string', nullable: true, enum: ['days', 'weeks', 'months', 'years'], description: 'Zeiteinheit oder null' },
						month: { type: 'integer', nullable: true, description: 'Bei seasonal: 1-12 oder null' },
						day: { type: 'integer', nullable: true, description: 'Bei seasonal: 1-31 oder null' }
					},
					required: ['type']
				},
				notes: { type: 'string', description: 'Zusätzliche Notizen/Details oder leerer String' }
			},
			required: ['title', 'categoryHint', 'recurrence', 'notes']
		}
	},
	required: ['task']
};

export interface TaskParseContext {
	currentUserName?: string;
	members?: string[];
	categories?: string[];
}

function buildTaskParsePrompt(referenceDateStr?: string, context?: TaskParseContext): string {
	const now = new Date();
	const today = referenceDateStr || new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(now);
	const [y, m, d] = today.split('-').map(Number);
	const dObj = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
	const weekday = new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', weekday: 'long' }).format(dObj);

	const calLines: string[] = [];
	for (let i = 0; i < 14; i++) {
		const dt = new Date(Date.UTC(y, m - 1, d + i, 12, 0, 0));
		const dStr = dt.toISOString().slice(0, 10);
		const wName = new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', weekday: 'long' }).format(dt);
		const rel = i === 0 ? 'heute' : i === 1 ? 'morgen' : i === 2 ? 'übermorgen' : i < 7 ? `diesen ${wName}` : `nächste Woche ${wName}`;
		calLines.push(`  - ${dStr} (${wName}, ${rel})`);
	}

	const availableCategories = context?.categories?.length
		? context.categories.join(', ')
		: 'Haus & Haushalt, Garten, Auto, Finanzen & Papierkram, Allgemein';

	let memberInfo = '';
	if (context?.currentUserName || context?.members?.length) {
		const parts: string[] = [];
		if (context.currentUserName) {
			parts.push(`Aktueller Sprecher ("ich"/"mir"/"mich"): ${context.currentUserName}`);
		}
		if (context.members?.length) {
			parts.push(`Haushaltsmitglieder: ${context.members.join(', ')}`);
		}
		memberInfo = `\nPersonen im Haushalt:\n- ${parts.join('\n- ')}\n`;
	}

	return `Du hilfst bei der Erfassung von Haushaltsaufgaben.
Analysiere die Eingabe (Text oder gesprochene Sprache) und extrahiere eine strukturierte Aufgabe.

Heute ist: ${weekday}, der ${today} (Zeitzone Europe/Berlin).
Kalender der nächsten 14 Tage:
${calLines.join('\n')}
${memberInfo}
Regeln:
- title: Kurzer, prägnanter Aufgabentitel im Infinitiv oder üblicher Form (z. B. "Rasen mähen", "Auto waschen", "Müll rausbringen"). Entferne Datumsangaben, Personen oder Füllwörter aus dem Titel.
- categoryHint: Ordne die Aufgabe einer passenden Kategorie zu (Vorhandene Kategorien: ${availableCategories}).
- dueDate: Berechne das Fälligkeitsdatum im Format YYYY-MM-DD exakt anhand des obigen Kalenders relativ zu ${today}. Wenn kein Datum genannt oder impliziert ist: null.
- assignedToName: Name der Person, der die Aufgabe zugewiesen werden soll. Wenn eine konkrete Person genannt wird (z. B. "Patrick soll...", "für Anna"), nutze deren Namen. Wenn keine Person explizit zugewiesen wird, gib null zurück.
- recurrence:
  - 'once' (Standard / einmalig), 'sliding' (gleitend nach Erledigung, z. B. "alle 2 Wochen"), 'fixed' (fester Rhythmus, z. B. "jeden Montag", "jeden Monat am 1."), 'seasonal' (saisonal/jährlich, z. B. "im Oktober").
- notes: Zusätzliche Details oder Notizen, sonst leerer String.`;
}

function cleanTask(rawTask: any): ParsedTaskResult {
	const raw = rawTask || {};
	const title = typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim().slice(0, 200) : 'Aufgabe';
	const categoryHint = typeof raw.categoryHint === 'string' && raw.categoryHint.trim()
		? raw.categoryHint.trim().slice(0, 100)
		: 'Haus & Haushalt';

	let dueDate: string | null = null;
	if (typeof raw.dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.dueDate.trim())) {
		dueDate = raw.dueDate.trim();
	}

	let assignedToName: string | null = null;
	if (typeof raw.assignedToName === 'string' && raw.assignedToName.trim() && raw.assignedToName.trim().toLowerCase() !== 'null') {
		assignedToName = raw.assignedToName.trim().slice(0, 100);
	}

	const rec = raw.recurrence || {};
	const validRecTypes = ['once', 'sliding', 'fixed', 'seasonal'];
	const recType = validRecTypes.includes(rec.type) ? (rec.type as ParsedTaskResult['recurrence']['type']) : 'once';
	const validUnits = ['days', 'weeks', 'months', 'years'];
	const recUnit = validUnits.includes(rec.unit) ? (rec.unit as ParsedTaskResult['recurrence']['unit']) : null;
	const interval = Number.isInteger(rec.interval) && rec.interval > 0 ? rec.interval : null;
	const month = Number.isInteger(rec.month) && rec.month >= 1 && rec.month <= 12 ? rec.month : null;
	const day = Number.isInteger(rec.day) && rec.day >= 1 && rec.day <= 31 ? rec.day : null;

	const notes = typeof raw.notes === 'string' ? raw.notes.trim().slice(0, 2000) : '';

	return {
		title,
		categoryHint,
		dueDate,
		assignedToName,
		recurrence: {
			type: recType,
			interval,
			unit: recUnit,
			month,
			day
		},
		notes
	};
}

export async function extractTask(
	parts: ({ text: string } | { inlineData: { mimeType: string; data: string } })[],
	referenceDateStr?: string,
	context?: TaskParseContext
): Promise<ParsedTaskResult> {
	if (!client) throw new Error('KI ist nicht konfiguriert');
	const prompt = buildTaskParsePrompt(referenceDateStr, context);

	const res = await client.models.generateContent({
		model: MODEL,
		contents: [
			{
				role: 'user',
				parts
			}
		],
		config: {
			systemInstruction: prompt,
			responseMimeType: 'application/json',
			responseJsonSchema: taskSchema,
			temperature: 0.1
		}
	});

	const parsed = JSON.parse(res.text ?? '{}');
	return cleanTask(parsed.task);
}

export function parseTaskFromText(
	text: string,
	referenceDateStr?: string,
	context?: TaskParseContext
): Promise<ParsedTaskResult> {
	return extractTask([{ text: `Eingabe: ${text}` }], referenceDateStr, context);
}

export function parseTaskFromAudio(
	audio: Buffer,
	mimeType: string,
	referenceDateStr?: string,
	context?: TaskParseContext
): Promise<ParsedTaskResult> {
	return extractTask([{ inlineData: { mimeType, data: audio.toString('base64') } }], referenceDateStr, context);
}
