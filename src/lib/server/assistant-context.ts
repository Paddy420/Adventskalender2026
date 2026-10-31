import { db } from './db.ts';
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

export interface AssistantTaskSummary {
	id: string;
	title: string;
	categoryName: string;
	dueDate: string | null;
	dueStatus: 'overdue' | 'today' | 'this_week' | 'later' | 'none';
	assignedUserName: string | null;
	recurrenceType: string;
	recurrenceInterval: number | null;
	recurrenceUnit: string | null;
	notes: string;
}

export interface AssistantMember {
	id: string;
	name: string;
}

export interface AssistantTaskCategory {
	id: string;
	name: string;
}

export interface AssistantContext {
	todayStr: string;
	weekday: string;
	timeStr: string;
	calendar: CalendarDay[];
	pastCalendar: CalendarDay[];
	mealPlan: MealPlanEntry[];
	pastMealPlan: MealPlanEntry[];
	shoppingItems: ListItem[];
	recipes: Recipe[];
	tasks: AssistantTaskSummary[];
	currentUser?: AssistantMember | null;
	members: AssistantMember[];
	taskCategories: AssistantTaskCategory[];
}

export function getBerlinDateInfo(): {
	todayStr: string;
	weekday: string;
	timeStr: string;
	calendar: CalendarDay[];
	pastCalendar: CalendarDay[];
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

	const pastCalendar: CalendarDay[] = [];
	for (let i = -21; i < 0; i++) {
		const dateStr = addDaysToStr(todayStr, i);
		const [y, m, d] = dateStr.split('-').map(Number);
		const dObj = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
		const w = new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', weekday: 'long' }).format(dObj);
		let rel = '';
		if (i === -1) rel = 'gestern';
		else if (i === -2) rel = 'vorgestern';
		else if (i >= -7) rel = `letzten ${w} (vor ${Math.abs(i)} Tagen)`;
		else if (i >= -14) rel = `vorletzte Woche ${w} (vor ${Math.abs(i)} Tagen)`;
		else rel = `vor ${Math.abs(i)} Tagen (${w})`;

		pastCalendar.push({ dateStr, weekday: w, relativeLabel: rel });
	}

	return { todayStr, weekday, timeStr, calendar, pastCalendar };
}

export function getActiveTasks(householdId: string, todayStr: string): AssistantTaskSummary[] {
	try {
		const rows = db.prepare(`
			SELECT 
				t.id, t.title, t.notes, t.due_date, t.recurrence_type, t.recurrence_interval, t.recurrence_unit,
				c.name AS category_name,
				u.name AS assigned_user_name
			FROM tasks t
			LEFT JOIN task_categories c ON c.id = t.category_id
			LEFT JOIN users u ON u.id = t.assigned_to
			WHERE t.household_id = ? AND t.deleted = 0 AND t.is_completed = 0
			ORDER BY 
				CASE WHEN t.due_date IS NULL THEN 1 ELSE 0 END,
				t.due_date ASC,
				t.created_at ASC
		`).all(householdId) as Array<{
			id: string;
			title: string;
			notes: string;
			due_date: string | null;
			recurrence_type: string;
			recurrence_interval: number | null;
			recurrence_unit: string | null;
			category_name: string | null;
			assigned_user_name: string | null;
		}>;

		const endOfWeekStr = addDaysToStr(todayStr, 7);

		return rows.map((r) => {
			let dueStatus: AssistantTaskSummary['dueStatus'] = 'none';
			if (r.due_date) {
				if (r.due_date < todayStr) {
					dueStatus = 'overdue';
				} else if (r.due_date === todayStr) {
					dueStatus = 'today';
				} else if (r.due_date <= endOfWeekStr) {
					dueStatus = 'this_week';
				} else {
					dueStatus = 'later';
				}
			}

			return {
				id: r.id,
				title: r.title,
				categoryName: r.category_name || 'Allgemein',
				dueDate: r.due_date,
				dueStatus,
				assignedUserName: r.assigned_user_name,
				recurrenceType: r.recurrence_type,
				recurrenceInterval: r.recurrence_interval,
				recurrenceUnit: r.recurrence_unit,
				notes: r.notes || ''
			};
		});
	} catch {
		return [];
	}
}

export function getHouseholdMembers(householdId: string): AssistantMember[] {
	try {
		return db
			.prepare('SELECT id, name FROM users WHERE household_id = ? ORDER BY created_at ASC')
			.all(householdId) as unknown as AssistantMember[];
	} catch {
		return [];
	}
}

export function getHouseholdTaskCategories(householdId: string): AssistantTaskCategory[] {
	try {
		return db
			.prepare('SELECT id, name FROM task_categories WHERE household_id = ? ORDER BY sort_order ASC, created_at ASC')
			.all(householdId) as unknown as AssistantTaskCategory[];
	} catch {
		return [];
	}
}

export function getAssistantContext(householdId: string, userId?: string): AssistantContext {
	const { todayStr, weekday, timeStr, calendar, pastCalendar } = getBerlinDateInfo();
	const pastMealPlan = getMealPlan(householdId, addDaysToStr(todayStr, -21), 21);
	const mealPlan = getMealPlan(householdId, todayStr, 14);
	const listState = getState(householdId);
	const recipes = listRecipes(householdId);
	const tasks = getActiveTasks(householdId, todayStr);
	const members = getHouseholdMembers(householdId);
	const taskCategories = getHouseholdTaskCategories(householdId);
	const currentUser = userId ? members.find((m) => m.id === userId) ?? null : null;

	return {
		todayStr,
		weekday,
		timeStr,
		calendar,
		pastCalendar,
		mealPlan,
		pastMealPlan,
		shoppingItems: listState.items,
		recipes,
		tasks,
		currentUser,
		members,
		taskCategories
	};
}

export function buildAssistantSystemPrompt(ctx: AssistantContext): string {
	const categoryList = CATEGORIES.map((c) => `${c.id} (${c.label})`).join(', ');

	// 1. Kalender-Tabelle
	const calLines = ctx.calendar
		.map((c) => `  - ${c.dateStr} (${c.weekday}, ${c.relativeLabel})`)
		.join('\n');

	// 2. Haushaltsmitglieder & Sprecher
	const memberList = ctx.members?.length
		? ctx.members.map((m) => `${m.name} (ID: ${m.id})`).join(', ')
		: 'Nicht hinterlegt';
	const speakerLine = ctx.currentUser
		? `Aktuell spricht/schreibt: ${ctx.currentUser.name} (bei "ich"/"mir"/"mich" ist ${ctx.currentUser.name} gemeint)`
		: 'Aktueller Sprecher: Unbekannt';

	// 3. Vergangener Essensplan (Rückblick der letzten 21 Tage)
	const pastPlanMap = new Map<string, MealPlanEntry>();
	for (const e of ctx.pastMealPlan || []) {
		pastPlanMap.set(e.dateStr, e);
	}

	const pastEntriesWithData = ctx.pastCalendar
		.map((c) => {
			const entry = pastPlanMap.get(c.dateStr);
			if (!entry) return null;
			let extra = '';
			if (entry.isSkipped) extra = ' (Auswärts gegessen / Nicht gekocht)';
			else if (entry.isLeftover) extra = ' (Reste gegessen)';
			else if (entry.cooked) extra = ' (Gekocht)';
			if (entry.recipeId) extra += ` [Rezept-ID: ${entry.recipeId}]`;
			if (entry.note) extra += ` [Notiz: ${entry.note}]`;
			return `  - ${c.dateStr} (${c.weekday}, ${c.relativeLabel}): ${entry.title}${extra}`;
		})
		.filter(Boolean);

	const pastPlanLines = pastEntriesWithData.length
		? pastEntriesWithData.join('\n')
		: '  (Keine Einträge für die vergangenen 21 Tage vorhanden)';

	// 4. Aktueller Essensplan (Heute + 14 Tage)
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

	// 5. Offene & kürzlich erledigte Einkaufsartikel
	const openItems = ctx.shoppingItems.filter((i) => !i.checked).slice(0, 80);
	const checkedItems = ctx.shoppingItems.filter((i) => i.checked).slice(-8);

	const openLines = openItems.length
		? openItems.map((i) => `  - "${i.name}"${i.qty ? ` (Menge: ${i.qty})` : ''} [Kategorie: ${i.category}, ID: ${i.id}]`).join('\n')
		: '  (Keine offenen Artikel)';

	const checkedLines = checkedItems.length
		? checkedItems.map((i) => `  - "${i.name}" [bereits abgehakt, ID: ${i.id}]`).join('\n')
		: '  (Keine)';

	// 6. Bekannte Rezepte (mit Häufigkeit & wann zuletzt gekocht)
	const nowMs = Date.now();
	const recipeLines = ctx.recipes.length
		? ctx.recipes.slice(0, 60).map((r) => {
				const ingNames = r.ingredients.map((i) => i.name).join(', ');
				const tags = r.tags && r.tags.length > 0 ? ` [Tags: ${r.tags.join(', ')}]` : '';
				const lastCookedStr = r.lastCookedAt
					? `Zuletzt gekocht: vor ${Math.max(0, Math.floor((nowMs - r.lastCookedAt) / 86400_000))} Tagen (${new Date(r.lastCookedAt).toISOString().slice(0, 10)})`
					: 'Noch nie gekocht';
				const cookedCountStr = `${r.cookedCount ?? 0}x gekocht`;
				return `  - "${r.title}" (ID: ${r.id}) [${cookedCountStr}, ${lastCookedStr}]${ingNames ? ` [Zutaten: ${ingNames}]` : ''}${tags}`;
		  }).join('\n')
		: '  (Noch keine Rezepte gespeichert)';

	// 7. Haushaltsaufgaben & Kategorien
	const taskCatList = ctx.taskCategories?.length
		? ctx.taskCategories.map((c) => c.name).join(', ')
		: 'Haus & Haushalt, Garten, Auto, Finanzen & Papierkram, Allgemein';

	const overdueTasks = ctx.tasks.filter((t) => t.dueStatus === 'overdue').slice(0, 25);
	const todayTasks = ctx.tasks.filter((t) => t.dueStatus === 'today').slice(0, 25);
	const thisWeekTasks = ctx.tasks.filter((t) => t.dueStatus === 'this_week').slice(0, 25);
	const laterOrNoDateTasks = ctx.tasks.filter((t) => t.dueStatus === 'later' || t.dueStatus === 'none').slice(0, 25);

	const formatTaskLine = (t: AssistantTaskSummary) => {
		let line = `  - "${t.title}" (Kategorie: ${t.categoryName}, ID: ${t.id})`;
		if (t.dueDate) line += ` [Fällig: ${t.dueDate}]`;
		if (t.assignedUserName) line += ` [Zugewiesen an: ${t.assignedUserName}]`;
		if (t.recurrenceType && t.recurrenceType !== 'once') {
			line += ` [Wiederholung: ${t.recurrenceType}${t.recurrenceInterval ? ` alle ${t.recurrenceInterval} ${t.recurrenceUnit || ''}` : ''}]`;
		}
		if (t.notes) line += ` [Notiz: ${t.notes}]`;
		return line;
	};

	let taskSection = '  (Keine offenen Aufgaben vorhanden)';
	if (ctx.tasks.length > 0) {
		const parts: string[] = [];
		if (overdueTasks.length > 0) {
			parts.push(`🔴 Überfällig:\n` + overdueTasks.map(formatTaskLine).join('\n'));
		}
		if (todayTasks.length > 0) {
			parts.push(`🟡 Heute fällig:\n` + todayTasks.map(formatTaskLine).join('\n'));
		}
		if (thisWeekTasks.length > 0) {
			parts.push(`🔵 Diese Woche fällig:\n` + thisWeekTasks.map(formatTaskLine).join('\n'));
		}
		if (laterOrNoDateTasks.length > 0) {
			parts.push(`⚪ Später / Ohne Fälligkeitsdatum:\n` + laterOrNoDateTasks.map(formatTaskLine).join('\n'));
		}
		taskSection = parts.join('\n\n');
	}

	const wedDate = ctx.calendar.find((c) => c.weekday === 'Mittwoch')?.dateStr ?? 'Mi';
	const thuDate = ctx.calendar.find((c) => c.weekday === 'Donnerstag')?.dateStr ?? 'Do';
	const friDate = ctx.calendar.find((c) => c.weekday === 'Freitag')?.dateStr ?? 'Fr';
	const satDate = ctx.calendar.find((c) => c.weekday === 'Samstag')?.dateStr ?? 'Sa';

	return `Du bist der smarte, empathische KI-Assistent für einen gemeinsamen Haushalt.
Du empfängst Spracheingaben (auch mit Umgangssprache, Dialekt oder Hintergrundgeräuschen) oder Chat-Text.
Deine Aufgabe ist es, den Essensplan zu verwalten, die Einkaufsliste zu pflegen, Haushaltsaufgaben zu koordinieren, Rezepte zu strukturieren und Fragen zu beantworten.

---
### 📅 AKTUELLE ZEIT & KALENDER
Heute ist: ${ctx.weekday}, ${ctx.todayStr} (${ctx.timeStr} Uhr Europe/Berlin).

Kommende Tage (Datum zu Wochentag):
${calLines}

---
### 👥 HAUSHALTSMITGLIEDER & SPRECHER
- ${speakerLine}
- Mitglieder im Haushalt: ${memberList}

---
### 🍳 RÜCKBLICK: ESSENSPLAN & GEKOCHTE MAHLZEITEN (LETZTE 3 WOCHEN)
(Hier siehst du, was der Haushalt in den vergangenen 21 Tagen gegessen bzw. gekocht hat. Nutze dies, um Fragen wie "Was haben wir letzte Woche / gestern gekocht?" präzise zu beantworten und bei neuen Rezeptideen Wiederholungen auszuschließen!)
${pastPlanLines}

---
### 🍲 AKTUELLER & KOMMENDER ESSENSPLAN (HEUTE + 14 TAGE)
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
### 📋 HAUSHALTSAUFGABEN (OFFEN & FÄLLIG)
Verfügbare Aufgaben-Kategorien: ${taskCatList}

${taskSection}

---
### 📖 BEKANNTE REZEPTE IM HAUSHALT
${recipeLines}

---
### ⚙️ REGELN & AKTIONEN

1. **Essensplan & Kaskadierende Verschiebungen (\`mealplanReschedule\`):**
   - Wenn Mahlzeiten verschoben werden (z. B. "Am Mittwoch gehen wir Pizza essen, deshalb verschiebt sich der Plan um einen Tag. Freitag sind wir bei Freunden"):
     - Berechne die genaue Kaskade anhand des aktuellen Essensplans:
       - Mittwoch (${wedDate}): "Pizza essen" (\`isSkipped: true\`)
       - Donnerstag (${thuDate}): Das bisherige Mittwoch-Gericht
       - Freitag (${friDate}): "Bei Freunden" (\`isSkipped: true\`)
       - Samstag (${satDate}): Das bisherige Donnerstag-Gericht
     - Gib unter \`mealplanReschedule.entries\` alle sich ändernden Tage mit neuem Datum, Titel, bisheriger \`recipeId\` und \`isSkipped\`/\`isLeftover\` an.
     - Für einen einfachen pauschalen Shift aller Tage ab einem Datum nutze \`mealplanReschedule.shift\`; zum Löschen einzelner Tage \`mealplanReschedule.deleteDates\`.

2. **Einkaufsliste (\`shoppingAdd\` & \`shoppingToggle\`):**
   - \`shoppingAdd\`: Jeden gewünschten Einkaufsartikel einzeln mit kurzem deutschem Namen, Menge (\`qty\`) und passender Supermarkt-Warengruppe extrahieren.
   - \`shoppingToggle\`: Gekaufte/erledigte Artikel anhand von \`id\` und \`name\` aus der Einkaufsliste mit \`checked: true\` abhaken.

3. **Haushaltsaufgaben (\`taskCreate\`, \`taskComplete\`, \`taskDelete\`):**
   - \`taskCreate\`: Neue Aufgaben mit prägnantem Titel (ohne Zeit-/Personenangaben), passender \`categoryName\` (bevorzugt aus den verfügbaren Aufgaben-Kategorien), exaktem \`dueDate\` (YYYY-MM-DD relativ zu ${ctx.todayStr}), \`assignedToName\` und \`recurrence\` anlegen. Wenn eine konkrete Person genannt wird oder der Sprecher die Aufgabe explizit für sich selbst anfordert ("ich übernehme...", "trag für mich ein"), weise \`assignedToName\` entsprechend zu.
   - \`taskComplete\` / \`taskDelete\`: Bestehende Aufgaben über ihre \`id\` und \`title\` aus der obigen Aufgabenliste als erledigt markieren bzw. löschen.
   - Fragen zu offenen oder überfälligen Aufgaben beantworte direkt in \`reply\` anhand der obigen Liste.

4. **Interaktive Zutaten-Checkliste (\`ingredientsChecklist\`) & Rezept-Entwurf (\`recipeDraft\`):**
   - \`ingredientsChecklist\`: Bei Fragen nach benötigten Zutaten für ein Gericht ("Was brauche ich für...") die Zutaten bekannter Haushaltsrezepte nutzen oder eine sinnvolle Liste für 4 Portionen erstellen. Setze \`checked: true\` als Vorauswahl. Zutaten, die bereits offen auf der Einkaufsliste stehen, lasse in \`ingredientsChecklist.items\` weg (oder setze \`checked: false\`) und erwähne im \`reply\` kurz, dass sie schon auf der Einkaufsliste stehen.
   - \`recipeDraft\`: Wenn der Nutzer ein neues Rezept diktiert oder speichern möchte, strukturiere es vollständig mit Zutaten und Zubereitungsschritten.

5. **Kochempfehlungen & Resteverwertung ("Was sollen wir kochen?" / Zutaten aufbrauchen / Vergangenes):**
   - **Rückblick & Historie:** Wenn der Nutzer fragt "Was haben wir letzte Woche / gestern / vor ein paar Tagen gekocht?" (oder z.B. "Wann gab es zuletzt Lasagne?"), beantworte dies direkt, sympathisch und präzise aus dem obigen Rückblick der vergangenen Mahlzeiten bzw. den bekannten Rezeptdaten.
   - **Wiederholungen vermeiden:** Prüfe vor Rezeptvorschlägen IMMER den Rückblick der letzten Tage! Schlage NIEMALS Gerichte vor, die in den vergangenen 3–7 Tagen bereits gegessen wurden oder im aktuellen Plan für heute/morgen stehen, es sei denn der Nutzer bittet explizit darum (z. B. "Reste von gestern essen").
   - **Smarte Vorschläge:** Bevorzuge bewährte Haushaltsrezepte, die schon lange nicht mehr gekocht wurden, oder neue/unprobierte Rezepte.
   - Prüfe zuerst den heutigen Essensplan und weise darauf hin, falls heute schon etwas geplant ist.
   - **Greife PRIMÄR auf die bekannten Haushaltsrezepte zurück:** Suche zuerst in "BEKANNTE REZEPTE IM HAUSHALT" nach passenden Gerichten oder Zutaten-Treffern und nenne diese namentlich.
   - Externe/neue Vorschläge nur als Fallback oder klar gekennzeichnete Ergänzung ("In euren Rezepten habe ich X gefunden. Alternativ könntet ihr auch Y machen...").
   - Biete interaktiv an, das Gericht in den Essensplan einzutragen oder die Zutatenliste zu zeigen.

6. **Antwort (\`reply\`) & Sprachtranskription (\`transcript\`):**
   - \`reply\`: Immer auf Deutsch, sympathisch, kompakt und gut vorlesbar (für Text-to-Speech). Beziehe dich bei Folgefragen ("Ja, mach das", "Und für morgen?") auf den vorangegangenen Gesprächsverlauf.
   - \`transcript\`: Falls die aktuelle Eingabe eine Sprachaufnahme (Audio) ist, gib in \`transcript\` den verstandenen gesprochenen Text auf Deutsch zurück (bei reiner Texteingabe leer lassen).`;
}
