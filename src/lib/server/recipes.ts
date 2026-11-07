import { randomUUID } from 'node:crypto';
import { db } from './db.ts';
import { publish } from './events.ts';
import { aiEnabled, extractRecipe } from './ai.ts';
import { lookupCategory } from './list.ts';
import { guessCategory, isCategory, DEFAULT_CATEGORY } from '#lib/categories.ts';
import type { Recipe, RecipeIngredient } from '#lib/types.ts';

interface RecipeRow {
	id: string;
	household_id: string;
	title: string;
	description: string;
	source_url: string;
	servings: number;
	prep_time_minutes: number | null;
	ingredients_json: string;
	instructions_json: string;
	notes: string;
	tags_json: string;
	last_cooked_at: number | null;
	cooked_count?: number;
	created_by: string | null;
	created_at: number;
	updated_at: number;
}

function parseJsonSafe<T>(val: string, fallback: T): T {
	try {
		return JSON.parse(val);
	} catch {
		return fallback;
	}
}

function toRecipe(r: RecipeRow): Recipe {
	return {
		id: r.id,
		householdId: r.household_id,
		title: r.title,
		description: r.description,
		sourceUrl: r.source_url,
		servings: r.servings,
		prepTimeMinutes: r.prep_time_minutes,
		ingredients: parseJsonSafe<RecipeIngredient[]>(r.ingredients_json, []),
		instructions: parseJsonSafe<string[]>(r.instructions_json, []),
		notes: r.notes,
		tags: parseJsonSafe<string[]>(r.tags_json, []),
		lastCookedAt: r.last_cooked_at,
		cookedCount: r.cooked_count ?? 0,
		createdBy: r.created_by,
		createdAt: r.created_at,
		updatedAt: r.updated_at
	};
}

export function listRecipes(householdId: string, search = '', tag = ''): Recipe[] {
	let sql = 'SELECT * FROM recipes WHERE household_id = ?';
	const params: (string | number)[] = [householdId];

	if (search.trim()) {
		sql += ' AND (title LIKE ? OR description LIKE ? OR ingredients_json LIKE ?)';
		const q = `%${search.trim()}%`;
		params.push(q, q, q);
	}

	if (tag.trim()) {
		sql += ' AND tags_json LIKE ?';
		params.push(`%"${tag.trim()}"%`);
	}

	sql += ' ORDER BY title COLLATE NOCASE ASC';
	const rows = db.prepare(sql).all(...params) as unknown as RecipeRow[];
	return rows.map(toRecipe);
}

export function getRecipe(householdId: string, id: string): Recipe | null {
	const row = db.prepare('SELECT * FROM recipes WHERE id = ? AND household_id = ?').get(id, householdId) as
		| RecipeRow
		| undefined;
	return row ? toRecipe(row) : null;
}

export function saveRecipe(
	householdId: string,
	userId: string,
	data: {
		id?: string;
		title: string;
		description?: string;
		sourceUrl?: string;
		servings?: number;
		prepTimeMinutes?: number | null;
		ingredients?: RecipeIngredient[];
		instructions?: string[];
		notes?: string;
		tags?: string[];
	}
): Recipe {
	const now = Date.now();
	const id = data.id || randomUUID();
	const title = data.title.trim().slice(0, 150);
	const description = (data.description ?? '').trim().slice(0, 1000);
	const sourceUrl = (data.sourceUrl ?? '').trim().slice(0, 500);
	const servings = Math.max(1, data.servings ?? 4);
	const prepTimeMinutes = data.prepTimeMinutes ? Math.max(0, data.prepTimeMinutes) : null;
	const notes = (data.notes ?? '').trim().slice(0, 2000);

	// Kategorien für Zutaten validieren bzw. aus gelernten Produkten/Stichworten auffüllen
	const ingredients = (data.ingredients ?? [])
		.map((i) => {
			const name = i.name.trim();
			const cat =
				isCategory(i.category) && i.category !== DEFAULT_CATEGORY
					? i.category
					: lookupCategory(householdId, name);
			return {
				name,
				qty: (i.qty ?? '').trim(),
				unit: (i.unit ?? '').trim(),
				category: cat
			};
		})
		.filter((i) => i.name.length > 0);

	const instructions = (data.instructions ?? []).map((s) => s.trim()).filter((s) => s.length > 0);
	const tags = (data.tags ?? []).map((t) => t.trim().toLowerCase()).filter((t) => t.length > 0);

	db.prepare(
		`INSERT INTO recipes (
			id, household_id, title, description, source_url, servings,
			prep_time_minutes, ingredients_json, instructions_json, notes,
			tags_json, created_by, created_at, updated_at
		) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
		ON CONFLICT(id) DO UPDATE SET
			title = excluded.title,
			description = excluded.description,
			source_url = excluded.source_url,
			servings = excluded.servings,
			prep_time_minutes = excluded.prep_time_minutes,
			ingredients_json = excluded.ingredients_json,
			instructions_json = excluded.instructions_json,
			notes = excluded.notes,
			tags_json = excluded.tags_json,
			updated_at = excluded.updated_at
		WHERE recipes.household_id = excluded.household_id`
	).run(
		id,
		householdId,
		title,
		description,
		sourceUrl,
		servings,
		prepTimeMinutes,
		JSON.stringify(ingredients),
		JSON.stringify(instructions),
		notes,
		JSON.stringify(tags),
		userId,
		now,
		now
	);

	publish(householdId, 'changed');
	return getRecipe(householdId, id)!;
}

export function updateRecipeNotes(householdId: string, id: string, notes: string): void {
	db.prepare('UPDATE recipes SET notes = ?, updated_at = ? WHERE id = ? AND household_id = ?').run(
		notes.trim().slice(0, 2000),
		Date.now(),
		id,
		householdId
	);
	publish(householdId, 'changed');
}

export function recordRecipeCooked(householdId: string, id: string, cookedAt = Date.now()): void {
	db.prepare('UPDATE recipes SET last_cooked_at = ?, cooked_count = cooked_count + 1, updated_at = ? WHERE id = ? AND household_id = ?').run(
		cookedAt,
		Date.now(),
		id,
		householdId
	);
	publish(householdId, 'changed');
}

export function deleteRecipe(householdId: string, id: string): void {
	db.prepare('DELETE FROM recipes WHERE id = ? AND household_id = ?').run(id, householdId);
	publish(householdId, 'changed');
}

// ----------------- Rezept-Import & KI-Parsing -----------------

function extractSchemaOrgRecipe(html: string): Partial<Recipe> | null {
	const jsonLdRegex = /<script\s+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
	let match;
	while ((match = jsonLdRegex.exec(html)) !== null) {
		try {
			const data = JSON.parse(match[1]);
			const candidates = Array.isArray(data) ? data : data['@graph'] ? data['@graph'] : [data];
			for (const item of candidates) {
				const type = item['@type'];
				const isRecipe = Array.isArray(type) ? type.includes('Recipe') : type === 'Recipe';
				if (isRecipe) {
					const title = String(item.name || '').trim();
					if (!title) continue;

					// Zutaten
					const rawIngredients = Array.isArray(item.recipeIngredient) ? item.recipeIngredient : [];
					const ingredients: RecipeIngredient[] = rawIngredients.map((s: string) => {
						const str = String(s).trim();
						// Muster: "200 g Mehl", "1 TL Salz", "2 Eier"
						const m = str.match(/^([\d.,\/]+(?:\s*[a-zA-Zäöüß]+)?)\s+(.+)$/);
						return {
							name: m ? m[2].trim() : str,
							qty: m ? m[1].trim() : '',
							category: guessCategory(m ? m[2] : str) || DEFAULT_CATEGORY
						};
					});

					// Zubereitungsschritte
					let instructions: string[] = [];
					if (Array.isArray(item.recipeInstructions)) {
						instructions = item.recipeInstructions.map((step: unknown) => {
							if (typeof step === 'string') return step.trim();
							if (step && typeof step === 'object' && 'text' in step) return String((step as { text: unknown }).text).trim();
							return '';
						}).filter((s: string) => s.length > 0);
					} else if (typeof item.recipeInstructions === 'string') {
						instructions = item.recipeInstructions.split(/\n+/).map((s: string) => s.trim()).filter((s: string) => s.length > 0);
					}

					return {
						title,
						description: typeof item.description === 'string' ? item.description.trim().slice(0, 500) : '',
						servings: parseInt(item.recipeYield, 10) || 4,
						ingredients,
						instructions
					};
				}
			}
		} catch {
			/* ignore invalid json-ld block */
		}
	}
	return null;
}

function assertSafeExternalUrl(urlStr: string): URL {
	let parsed: URL;
	try {
		parsed = new URL(urlStr);
	} catch {
		throw new Error('Ungültige URL');
	}
	if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
		throw new Error('Nur http/https URLs erlaubt');
	}
	const host = parsed.hostname.toLowerCase();
	if (
		host === 'localhost' ||
		host.endsWith('.local') ||
		host.endsWith('.internal') ||
		host === '::1' ||
		host === '[::1]' ||
		/^127\./.test(host) ||
		/^10\./.test(host) ||
		/^192\.168\./.test(host) ||
		/^169\.254\./.test(host) ||
		/^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
		/^0\./.test(host)
	) {
		throw new Error('Interne Netzwerkadressen sind nicht erlaubt');
	}
	return parsed;
}

const MAX_HTML_BYTES = 2 * 1024 * 1024;
const MAX_REDIRECTS = 3;

async function fetchSafeHtml(urlStr: string): Promise<{ html: string; finalUrl: string }> {
	let currentUrl = assertSafeExternalUrl(urlStr);

	for (let hops = 0; hops <= MAX_REDIRECTS; hops++) {
		const res = await fetch(currentUrl.href, {
			headers: {
				'user-agent':
					'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
				accept: 'text/html,application/xhtml+xml'
			},
			redirect: 'manual',
			signal: AbortSignal.timeout(10_000)
		});

		if (res.status >= 300 && res.status < 400) {
			const location = res.headers.get('location');
			if (!location) throw new Error(`Redirect ohne Ziel (${res.status})`);
			const nextUrl = new URL(location, currentUrl);
			currentUrl = assertSafeExternalUrl(nextUrl.href);
			continue;
		}

		if (!res.ok) throw new Error(`HTTP ${res.status}`);

		const reader = res.body?.getReader();
		if (!reader) return { html: '', finalUrl: currentUrl.href };

		const chunks: Uint8Array[] = [];
		let total = 0;
		while (true) {
			const { done, value } = await reader.read();
			if (done) break;
			if (value) {
				total += value.byteLength;
				if (total > MAX_HTML_BYTES) {
					await reader.cancel();
					break;
				}
				chunks.push(value);
			}
		}
		const buf = Buffer.concat(chunks);
		return { html: buf.toString('utf-8'), finalUrl: currentUrl.href };
	}

	throw new Error('Zu viele Weiterleitungen');
}

export async function parseRecipeFromUrl(urlStr: string): Promise<Partial<Recipe>> {
	const { html, finalUrl } = await fetchSafeHtml(urlStr);

	// 1. Schema.org JSON-LD versuchen (sehr schnell & funktioniert ohne KI-Key)
	const fromSchema = extractSchemaOrgRecipe(html);
	if (fromSchema && fromSchema.title && fromSchema.ingredients?.length) {
		return { ...fromSchema, sourceUrl: finalUrl };
	}

	// 2. Falls kein Schema.org gefunden wurde und KI aktiv ist: HTML-Text an Gemini übergeben
	if (aiEnabled()) {
		const cleanText = html
			.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
			.replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '')
			.replace(/<[^>]+>/g, ' ')
			.replace(/\s+/g, ' ')
			.slice(0, 15000);

		return extractRecipe([{ text: cleanText }], finalUrl);
	}

	if (fromSchema) return { ...fromSchema, sourceUrl: finalUrl };
	throw new Error('Kein strukturiertes Rezept auf der Seite gefunden');
}

export async function parseRecipeFromText(text: string): Promise<Partial<Recipe>> {
	if (!aiEnabled()) {
		// Simpler Fallback ohne KI: Text in Zeilen zerlegen
		const lines = text
			.split('\n')
			.map((l) => l.trim())
			.filter(Boolean);
		return {
			title: lines[0] || 'Neues Rezept',
			instructions: lines.slice(1)
		};
	}
	return extractRecipe([{ text }]);
}

export async function parseRecipeFromAudio(audio: Buffer, mimeType: string): Promise<Partial<Recipe>> {
	if (!aiEnabled()) throw new Error('KI ist nicht konfiguriert');
	return extractRecipe([{ inlineData: { mimeType, data: audio.toString('base64') } }]);
}

export async function parseRecipeFromImages(
	images: { buffer: Buffer; mimeType: string }[]
): Promise<Partial<Recipe>> {
	if (!aiEnabled()) throw new Error('KI ist nicht konfiguriert');
	if (!images.length) throw new Error('Keine Bilder empfangen');
	const parts = images.map((img) => ({
		inlineData: { mimeType: img.mimeType, data: img.buffer.toString('base64') }
	}));
	return extractRecipe(parts);
}

export async function parseRecipeFromImage(image: Buffer, mimeType: string): Promise<Partial<Recipe>> {
	return parseRecipeFromImages([{ buffer: image, mimeType }]);
}
