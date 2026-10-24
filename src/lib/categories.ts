// Warengruppen in typischer Laufreihenfolge im Supermarkt.
export const CATEGORIES = [
	{ id: 'obst-gemuese', label: 'Obst & Gemüse', icon: '🥦' },
	{ id: 'brot', label: 'Brot & Backwaren', icon: '🥖' },
	{ id: 'kuehlregal', label: 'Kühlregal & Käse', icon: '🧀' },
	{ id: 'fleisch-fisch', label: 'Fleisch & Fisch', icon: '🥩' },
	{ id: 'tiefkuehl', label: 'Tiefkühl', icon: '🧊' },
	{ id: 'trocken', label: 'Nudeln, Reis & Trockenware', icon: '🍝' },
	{ id: 'konserven', label: 'Konserven & Saucen', icon: '🥫' },
	{ id: 'backen-gewuerze', label: 'Backen & Gewürze', icon: '🧂' },
	{ id: 'fruehstueck', label: 'Frühstück & Süßes', icon: '🍯' },
	{ id: 'snacks', label: 'Snacks', icon: '🥨' },
	{ id: 'getraenke', label: 'Getränke', icon: '🥤' },
	{ id: 'drogerie', label: 'Drogerie & Haushalt', icon: '🧻' },
	{ id: 'sonstiges', label: 'Sonstiges', icon: '🛒' }
] as const;

export type CategoryId = (typeof CATEGORIES)[number]['id'];
export const CATEGORY_IDS = CATEGORIES.map((c) => c.id) as CategoryId[];
export const DEFAULT_CATEGORY: CategoryId = 'sonstiges';

export function isCategory(v: unknown): v is CategoryId {
	return typeof v === 'string' && (CATEGORY_IDS as string[]).includes(v);
}

export function categoryIndex(id: string): number {
	const i = CATEGORY_IDS.indexOf(id as CategoryId);
	return i === -1 ? CATEGORY_IDS.length : i;
}

// Fallback-Zuordnung per Stichwort (funktioniert auch ohne KI).
const KEYWORDS: Record<CategoryId, string[]> = {
	'obst-gemuese': [
		'apfel', 'äpfel', 'banane', 'birne', 'zitrone', 'limette', 'orange', 'mandarine', 'traube',
		'beere', 'kiwi', 'mango', 'ananas', 'melone', 'avocado', 'tomate', 'gurke', 'paprika',
		'zwiebel', 'knoblauch', 'kartoffel', 'karotte', 'möhre', 'salat', 'rucola', 'spinat',
		'brokkoli', 'blumenkohl', 'zucchini', 'aubergine', 'pilz', 'champignon', 'lauch', 'porree',
		'sellerie', 'ingwer', 'kohl', 'kräuter', 'petersilie', 'basilikum', 'schnittlauch',
		'koriander', 'radieschen', 'süßkartoffel', 'kürbis', 'mais', 'frühlingszwiebel', 'obst', 'gemüse'
	],
	brot: ['brot', 'brötchen', 'toast', 'baguette', 'croissant', 'brezel', 'wrap', 'tortilla', 'ciabatta', 'semmel'],
	kuehlregal: [
		'milch', 'käse', 'gouda', 'emmentaler', 'mozzarella', 'parmesan', 'feta', 'butter', 'joghurt',
		'quark', 'sahne', 'schmand', 'creme fraiche', 'crème fraîche', 'frischkäse', 'ei', 'eier',
		'tofu', 'margarine', 'skyr', 'mascarpone', 'ricotta', 'halloumi', 'pudding', 'aufstrich', 'hummus'
	],
	'fleisch-fisch': [
		'fleisch', 'hähnchen', 'huhn', 'hühnchen', 'pute', 'rind', 'hack', 'schwein', 'wurst', 'salami',
		'schinken', 'speck', 'bacon', 'lachs', 'fisch', 'thunfisch', 'garnele', 'shrimp', 'steak',
		'schnitzel', 'aufschnitt', 'würstchen', 'bratwurst', 'filet'
	],
	tiefkuehl: ['tiefkühl', 'tk ', 'pizza', 'eis', 'pommes', 'fischstäbchen', 'erbsen tk', 'rahmspinat'],
	trocken: [
		'nudel', 'spaghetti', 'penne', 'pasta', 'reis', 'couscous', 'bulgur', 'quinoa', 'linsen',
		'mehl', 'haferflocken', 'müsli', 'cornflakes', 'lasagne', 'gnocchi', 'spätzle', 'kichererbsen', 'semmelbrösel'
	],
	konserven: [
		'dose', 'passata', 'tomatenmark', 'gehackte tomaten', 'ketchup', 'senf', 'mayo', 'mayonnaise',
		'soße', 'sauce', 'pesto', 'brühe', 'fond', 'kokosmilch', 'sojasauce', 'essig', 'öl',
		'olivenöl', 'oliven', 'gurken glas', 'mais dose', 'bohnen', 'suppe'
	],
	'backen-gewuerze': [
		'zucker', 'salz', 'pfeffer', 'gewürz', 'paprikapulver', 'curry', 'zimt', 'backpulver', 'hefe',
		'vanille', 'oregano', 'kakao', 'puderzucker', 'speisestärke', 'natron', 'muskat', 'chili'
	],
	fruehstueck: [
		'marmelade', 'konfitüre', 'honig', 'nutella', 'schokolade', 'kaffee', 'tee', 'kakao',
		'kekse', 'cerealien', 'erdnussbutter', 'sirup'
	],
	snacks: ['chips', 'nüsse', 'flips', 'gummibär', 'süßigkeit', 'cracker', 'salzstangen', 'popcorn', 'riegel'],
	getraenke: [
		'wasser', 'sprudel', 'saft', 'cola', 'limo', 'bier', 'wein', 'sekt', 'schorle', 'eistee',
		'mate', 'hafermilch', 'sojamilch', 'mandelmilch', 'energy'
	],
	drogerie: [
		'klopapier', 'toilettenpapier', 'küchenrolle', 'taschentücher', 'spülmittel', 'spülmaschine',
		'tabs', 'waschmittel', 'weichspüler', 'shampoo', 'duschgel', 'seife', 'zahnpasta', 'zahnbürste',
		'deo', 'müllbeutel', 'schwamm', 'putzmittel', 'reiniger', 'alufolie', 'frischhaltefolie',
		'backpapier', 'windeln', 'creme', 'rasier', 'batterien', 'tampons', 'binden', 'wattepads'
	],
	sonstiges: []
};

export function normalizeName(name: string): string {
	return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function guessCategory(name: string): CategoryId | null {
	const n = ` ${normalizeName(name)} `;
	let best: { cat: CategoryId; len: number } | null = null;
	for (const cat of CATEGORY_IDS) {
		for (const kw of KEYWORDS[cat]) {
			// Ganze Wörter für sehr kurze Stichwörter, sonst Teilstring (Goudakäse → käse).
			const hit = kw.length <= 3 ? n.includes(` ${kw} `) : n.includes(kw);
			if (hit && (!best || kw.length > best.len)) best = { cat, len: kw.length };
		}
	}
	return best?.cat ?? null;
}
