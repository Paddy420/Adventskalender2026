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
		contents: [{ role: 'user', parts: [{ text: EXTRACT_PROMPT }, ...parts] }],
		config: { responseMimeType: 'application/json', responseJsonSchema: itemsSchema, temperature: 0 }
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
						text: `Ordne diese Einkaufsartikel jeweils einer Supermarkt-Warengruppe zu. Gruppen: ${categoryList}.\nArtikel:\n${names.map((n) => `- ${n}`).join('\n')}`
					}
				]
			}
		],
		config: {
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
				parts: [
					{
						text: `Analysiere die Eingabe (Text oder gesprochene Sprache) und extrahiere daraus ein strukturiertes deutschsprachiges Kochrezept. Ordne jeder Zutat eine passende Supermarkt-Warengruppe zu (${categoryList}).`
					},
					...parts
				]
			}
		],
		config: {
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
