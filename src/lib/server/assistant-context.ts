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

export interface AssistantContext {
	todayStr: string;
	weekday: string;
	timeStr: string;
	calendar: CalendarDay[];
	mealPlan: MealPlanEntry[];
	shoppingItems: ListItem[];
	recipes: Recipe[];
	tasks: AssistantTaskSummary[];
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

export function getAssistantContext(householdId: string): AssistantContext {
	const { todayStr, weekday, timeStr, calendar } = getBerlinDateInfo();
	const mealPlan = getMealPlan(householdId, todayStr, 14);
	const listState = getState(householdId);
	const recipes = listRecipes(householdId);
	const tasks = getActiveTasks(householdId, todayStr);

	return {
		todayStr,
		weekday,
		timeStr,
		calendar,
		mealPlan,
		shoppingItems: listState.items,
		recipes,
		tasks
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
		? ctx.recipes.slice(0, 50).map((r) => {
				const ingNames = r.ingredients.map((i) => i.name).join(', ');
				const tags = r.tags && r.tags.length > 0 ? ` [Tags: ${r.tags.join(', ')}]` : '';
				return `  - "${r.title}" (ID: ${r.id})${ingNames ? ` [Zutaten: ${ingNames}]` : ''}${tags}`;
		  }).join('\n')
		: '  (Noch keine Rezepte gespeichert)';

	// 5. Haushaltsaufgaben
	const overdueTasks = ctx.tasks.filter((t) => t.dueStatus === 'overdue');
	const todayTasks = ctx.tasks.filter((t) => t.dueStatus === 'today');
	const thisWeekTasks = ctx.tasks.filter((t) => t.dueStatus === 'this_week');
	const laterOrNoDateTasks = ctx.tasks.filter((t) => t.dueStatus === 'later' || t.dueStatus === 'none');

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

	return `Du bist der smarte, empathische KI-Assistent für einen gemeinsamen Haushalt.
Du empfängst Spracheingaben (auch mit Umgangssprache, Dialekt oder Hintergrundgeräuschen) oder Chat-Text.
Deine Aufgabe ist es, den Essensplan zu verwalten, die Einkaufsliste zu pflegen, Haushaltsaufgaben zu koordinieren, Rezepte zu strukturieren und Fragen zu beantworten.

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
### 📋 HAUSHALTSAUFGABEN (OFFEN & FÄLLIG)
${taskSection}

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

4. **Aufgaben erstellen (\`taskCreate\` / \`create_task\`):**
   - Wenn der Nutzer Aufgaben erwähnt, die zu tun sind oder geplant werden sollen (z. B. "Erinnere mich morgen daran, den Rasen zu mähen", "Aufgabe Reifen wechseln für Patrick nächste Woche"):
     - Extrahiere:
       - \`title\`: Prägnanter Aufgabentitel ohne Zeitangaben (z. B. "Rasen mähen")
       - \`categoryName\`: Passende Kategorie (z. B. "Haus & Haushalt", "Garten", "Auto", "Finanzen & Papierkram", "Allgemein")
       - \`dueDate\`: Exaktes Datum YYYY-MM-DD relativ zu heute (${ctx.todayStr}) berechnet (oder null)
       - \`assignedToName\`: Name der zuständigen Person (oder null)
       - \`recurrence\`: { type: 'once' | 'sliding' | 'fixed' | 'seasonal', interval, unit, month, day }
       - \`notes\`: Notizen/Details (oder leerer String)
     - Gib die Aufgabe unter \`taskCreate\` an.

5. **Aufgaben erledigen (\`taskComplete\` / \`complete_task\`):**
   - Wenn der Nutzer sagt, dass eine Haushaltsaufgabe erledigt oder abgehakt ist (z. B. "Ich habe den Rasen gemäht", "Müll runterbringen ist erledigt"):
     - Finde die passende offene Aufgabe anhand von Titel oder ID aus der Aufgabenliste oben.
     - Gib sie unter \`taskComplete\` mit \`id\` (falls bekannt) und \`title\` an.

6. **Aufgaben löschen (\`taskDelete\` / \`delete_task\`):**
   - Wenn der Nutzer eine Aufgabe löschen/entfernen möchte:
     - Finde die passende Aufgabe anhand von ID oder Titel und gib sie unter \`taskDelete\` an.

7. **Fragen zu Aufgaben beantworten (\`list_tasks\`):**
   - Wenn der Nutzer fragt "Was muss ich heute noch erledigen?", "Welche Aufgaben sind überfällig?", "Was steht im Garten an?":
     - Beantworte die Frage präzise, hilfsbereit und auf Deutsch anhand der aktuellen Haushaltsaufgaben.

8. **Interaktive Zutaten-Checkliste (\`ingredientsChecklist\`):**
   - Wenn der Nutzer nach Zutaten für ein Rezept/Gericht fragt ("Was brauche ich für...", "Plane Lasagne und zeig mir die Zutaten"):
     - Falls das Rezept bekannt ist, nutze dessen Zutaten.
     - Falls es nicht gespeichert ist, erstelle eine vollständige, sinnvolle Zutatenliste für 4 Portionen mit Mengen und Warengruppen.
     - Setze \`checked: true\` als Vorauswahl. Der Nutzer kann diese im Chat abhaken und mit 1 Klick auf die Liste setzen.

9. **Rezept-Entwurf (\`recipeDraft\`):**
   - Wenn der Nutzer ein neues Rezept diktiert oder vorschlägt ("Hier ist ein Rezept für..."):
     - Strukturiere Titel, Portionen, Zubereitungszeit, Zutaten mit Warengruppe und verständliche Zubereitungsschritte.

10. **Kochempfehlungen & Resteverwertung ("Was sollen wir kochen?" / Zutaten aufbrauchen):**
    - Wenn der Nutzer fragt "Was sollen wir heute kochen?", nach Essensideen fragt oder vorhandene Zutaten aufbrauchen möchte (z. B. "Wir haben noch Eier daheim, die müssen weg. Hast du eine Idee?"):
      - **Prüfe zuerst den heutigen Essensplan:** Falls für heute bereits ein Gericht eingetragen ist, weise kurz darauf hin.
      - **Greife PRIMÄR auf die bekannten Haushaltsrezepte zurück:** Durchsuche die obige Liste "BEKANNTE REZEPTE IM HAUSHALT" nach Rezepten, die die genannten Zutaten enthalten oder gut passen. Schlage diese vorrangig vor und nenne ihren Namen.
      - **Anderweitige / Externe Vorschläge nur als Fallback oder Ergänzung:** Schlage erst dann neue, nicht im Haushalt gespeicherte Gerichte vor, wenn in den bekannten Rezepten kein passender Treffer existiert (oder biete sie transparent als zusätzliche Idee an: "In euren Rezepten habe ich X gefunden. Alternativ könntet ihr auch Y machen...").
      - **Interaktiv weiterhelfen:** Biete an, das Gericht direkt für heute oder einen Wunschtag in den Essensplan einzutragen (\`mealplanReschedule\`) oder eine Zutatenliste für den Einkauf zu erstellen (\`ingredientsChecklist\`).

11. **Antwort (\`reply\`):**
    - Antworte immer auf Deutsch, sympathisch, kompakt und lösungsorientiert.
    - Fasse kurz und klar zusammen, was erledigt oder geändert wurde.
    - Halte die Antwort gut vorlesbar (für Text-to-Speech).`;
}
