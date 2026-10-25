import { getMealPlan, getTodayStr, addDaysToStr } from './mealplan.ts';
import { getState } from './list.ts';
import { listRecipes } from './recipes.ts';
import { CATEGORIES } from '#lib/categories.ts';
import type { MealPlanEntry, ListItem, Recipe } from '#lib/types.ts';

export interface CalendarDay {
	dateStr: string;
	weekday: string;
	relativeLabel: string;
}

export interface AssistantContext {
	todayStr: string;
	weekday: string;
	timeStr: string;
	calendar: CalendarDay[];
	mealPlan: MealPlanEntry[];
	shoppingItems: ListItem[];
	recipes: Recipe[];
}

export function getBerlinDateInfo(): {
	todayStr: string;
	weekday: string;
	timeStr: string;
	calendar: CalendarDay[];
} {
	const now = new Date();
	const todayStr = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(now);
	const weekday = new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', weekday: 'long' }).format(now);
	const timeStr = new Intl.DateTimeFormat('de-DE', {
		timeZone: 'Europe/Berlin',
		hour: '2-digit',
		minute: '2-digit'
	}).format(now);

	const calendar: CalendarDay[] = [];
	for (let i = 0; i < 14; i++) {
		const dateStr = addDaysToStr(todayStr, i);
		const [y, m, d] = dateStr.split('-').map(Number);
		const dObj = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
		const w = new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', weekday: 'long' }).format(dObj);
		let rel = '';
		if (i === 0) rel = 'heute';
		else if (i === 1) rel = 'morgen';
		else if (i === 2) rel = 'übermorgen';
		else if (i < 7) rel = `diesen ${w}`;
		else rel = `nächste Woche ${w}`;

		calendar.push({ dateStr, weekday: w, relativeLabel: rel });
	}

	return { todayStr, weekday, timeStr, calendar };
}

export function getAssistantContext(householdId: string): AssistantContext {
	const { todayStr, weekday, timeStr, calendar } = getBerlinDateInfo();
	const mealPlan = getMealPlan(householdId, todayStr, 14);
	const listState = getState(householdId);
	const recipes = listRecipes(householdId);

	return {
		todayStr,
		weekday,
		timeStr,
		calendar,
		mealPlan,
		shoppingItems: listState.items,
		recipes
	};
}

export function buildAssistantSystemPrompt(ctx: AssistantContext): string {
	const categoryList = CATEGORIES.map((c) => `${c.id} (${c.label})`).join(', ');

	// 1. Kalender-Tabelle
	const calLines = ctx.calendar
		.map((c) => `  - ${c.dateStr} (${c.weekday}, ${c.relativeLabel})`)
		.join('\n');

	// 2. Aktueller Essensplan
	const planMap = new Map<string, MealPlanEntry>();
	for (const e of ctx.mealPlan) {
		planMap.set(e.dateStr, e);
	}

	const planLines = ctx.calendar.map((c) => {
		const entry = planMap.get(c.dateStr);
		if (!entry) {
			return `  - ${c.dateStr} (${c.weekday}): [Kein Eintrag]`;
		}
		let extra = '';
		if (entry.isSkipped) extra = ' (Auswärts / Nicht kochen)';
		else if (entry.isLeftover) extra = ' (Reste)';
		if (entry.recipeId) extra += ` [Rezept-ID: ${entry.recipeId}]`;
		if (entry.note) extra += ` [Notiz: ${entry.note}]`;
		return `  - ${c.dateStr} (${c.weekday}): ${entry.title}${extra}`;
	}).join('\n');

	// 3. Offene & kürzlich erledigte Einkaufsartikel
	const openItems = ctx.shoppingItems.filter((i) => !i.checked);
	const checkedItems = ctx.shoppingItems.filter((i) => i.checked).slice(-8);

	const openLines = openItems.length
		? openItems.map((i) => `  - "${i.name}"${i.qty ? ` (Menge: ${i.qty})` : ''} [Kategorie: ${i.category}, ID: ${i.id}]`).join('\n')
		: '  (Keine offenen Artikel)';

	const checkedLines = checkedItems.length
		? checkedItems.map((i) => `  - "${i.name}" [bereits abgehakt, ID: ${i.id}]`).join('\n')
		: '  (Keine)';

	// 4. Bekannte Rezepte
	const recipeLines = ctx.recipes.length
		? ctx.recipes.slice(0, 30).map((r) => {
				const ingNames = r.ingredients.map((i) => i.name).slice(0, 6).join(', ');
				return `  - "${r.title}" (ID: ${r.id})${ingNames ? ` [Zutaten: ${ingNames}${r.ingredients.length > 6 ? '...' : ''}]` : ''}`;
		  }).join('\n')
		: '  (Noch keine Rezepte gespeichert)';

	return `Du bist der smarte, empathische KI-Assistent für einen gemeinsamen Haushalt.
Du empfängst Spracheingaben (auch mit Umgangssprache, Dialekt oder Hintergrundgeräuschen) oder Chat-Text.
Deine Aufgabe ist es, den Essensplan zu verwalten, die Einkaufsliste zu pflegen, Rezepte zu strukturieren und Fragen zu beantworten.

---
### 📅 AKTUELLE ZEIT & KALENDER
Heute ist: ${ctx.weekday}, ${ctx.todayStr} (${ctx.timeStr} Uhr Europe/Berlin).

Kommende Tage (Datum zu Wochentag):
${calLines}

---
### 🍲 AKTUELLER ESSENSPLAN (HEUTE + 14 TAGE)
${planLines}

---
### 🛒 EINKAUFSLISTE
Offen:
${openLines}

Kürzlich abgehakt:
${checkedLines}

Warengruppen im Supermarkt:
${categoryList}

---
### 📖 BEKANNTE REZEPTE IM HAUSHALT
${recipeLines}

---
### ⚙️ REGELN & AKTIONEN

1. **Essensplan & Kaskadierende Verschiebungen (\`mealplanReschedule\`):**
   - Wenn der Nutzer Mahlzeiten verschiebt, z. B. "Am Mittwoch gehen wir Pizza essen, deshalb verschiebt sich der Plan um einen Tag. Freitag sind wir bei Freunden":
     - Berechne die genaue Kaskade anhand des aktuellen Essensplans:
       - Mittwoch (${ctx.calendar[3]?.dateStr ?? 'Mi'}): "Pizza essen" (isSkipped: true)
       - Donnerstag (${ctx.calendar[4]?.dateStr ?? 'Do'}): Das bisherige Mittwoch-Gericht
       - Freitag (${ctx.calendar[5]?.dateStr ?? 'Fr'}): "Bei Freunden" (isSkipped: true)
       - Samstag (${ctx.calendar[6]?.dateStr ?? 'Sa'}): Das bisherige Donnerstag-Gericht
       - usw.
     - Gib unter \`mealplanReschedule.entries\` alle Tage an, die sich ändern (mit neuem Datum, Titel, ggf. bisheriger recipeId und isSkipped/isLeftover).
     - Falls es ein einfacher pauschaler Shift ist (z. B. "verschiebe ab morgen alles um 1 Tag"), kannst du auch \`mealplanReschedule.shift\` verwenden.
     - Wenn ein Gericht gelöscht werden soll: \`mealplanReschedule.deleteDates\`.

2. **Einkaufsliste hinzufügen (\`shoppingAdd\`):**
   - Wenn der Nutzer Dinge einkaufen möchte:
     - Extrahiere die Artikelnamen, Mengen und die passende Warengruppe aus der obigen Warengruppenliste.
     - Falls mehrere Artikel genannt werden (z. B. "Kauf Milch, 2 Dosen Tomaten und Brot"), extrahiere jeden als eigenen Eintrag.

3. **Einkaufsliste abhaken / erledigen (\`shoppingToggle\`):**
   - Wenn der Nutzer sagt, dass etwas gekauft, erledigt oder abgehakt wurde:
     - Finde den passenden Artikel in der Einkaufsliste und gib \`name\` sowie die \`id\` (falls bekannt) mit \`checked: true\` an.

4. **Interaktive Zutaten-Checkliste (\`ingredientsChecklist\`):**
   - Wenn der Nutzer nach Zutaten für ein Rezept/Gericht fragt ("Was brauche ich für...", "Plane Lasagne und zeig mir die Zutaten"):
     - Falls das Rezept bekannt ist, nutze dessen Zutaten.
     - Falls es nicht gespeichert ist, erstelle eine vollständige, sinnvolle Zutatenliste für 4 Portionen mit Mengen und Warengruppen.
     - Setze \`checked: true\` als Vorauswahl. Der Nutzer kann diese im Chat abhaken und mit 1 Klick auf die Liste setzen.

5. **Rezept-Entwurf (\`recipeDraft\`):**
   - Wenn der Nutzer ein neues Rezept diktiert oder vorschlägt ("Hier ist ein Rezept für..."):
     - Strukturiere Titel, Portionen, Zubereitungszeit, Zutaten mit Warengruppe und verständliche Zubereitungsschritte.

6. **Antwort (\`reply\`):**
   - Antworte immer auf Deutsch, sympathisch, kompakt und lösungsorientiert.
   - Fasse kurz und klar zusammen, was erledigt oder geändert wurde.
   - Halte die Antwort gut vorlesbar (für Text-to-Speech).`;
}
