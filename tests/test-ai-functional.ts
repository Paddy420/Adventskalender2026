import assert from 'node:assert';
import { randomUUID } from 'node:crypto';
import { db } from '../src/lib/server/db.ts';
import {
	aiEnabled,
	extractFromText,
	categorize,
	extractRecipe,
	parseTaskFromText
} from '../src/lib/server/ai.ts';
import {
	getAssistantContext,
	buildAssistantSystemPrompt
} from '../src/lib/server/assistant-context.ts';
import {
	processAssistantInput,
	executeShoppingAddDirect,
	executeTaskList
} from '../src/lib/server/assistant-actions.ts';
import { saveRecipe } from '../src/lib/server/recipes.ts';
import { getMealPlan } from '../src/lib/server/mealplan.ts';

async function runAiFunctionalTests() {
	console.log('🧪 Starte umfassende KI-Funktionstests...');

	if (!aiEnabled()) {
		throw new Error('GEMINI_API_KEY ist nicht gesetzt – KI-Funktionstests können nicht ausgeführt werden!');
	}

	const householdId = 'test-ai-func-' + randomUUID().slice(0, 8);
	const userPatrickId = 'u-patrick-' + randomUUID().slice(0, 8);
	const userAnnaId = 'u-anna-' + randomUUID().slice(0, 8);
	const customCatId = 'cat-pets-' + randomUUID().slice(0, 8);
	const now = Date.now();

	try {
		// 1. Setup Haushalt mit 2 Mitgliedern (Patrick & Anna) und eigener Kategorie
		db.prepare('INSERT INTO households (id, name, created_at) VALUES (?, ?, ?)').run(
			householdId,
			'KI-Test-Haushalt',
			now
		);
		db.prepare(
			'INSERT INTO users (id, household_id, name, username, password_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)'
		).run(userPatrickId, householdId, 'Patrick', 'patrick_ai_' + now, 'hash', now);
		db.prepare(
			'INSERT INTO users (id, household_id, name, username, password_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)'
		).run(userAnnaId, householdId, 'Anna', 'anna_ai_' + now, 'hash', now + 1);

		db.prepare(
			'INSERT INTO task_categories (id, household_id, name, icon, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?)'
		).run(customCatId, householdId, 'Haustiere & Hof', 'heart', 0, now);

		// Rezept im Haushalt hinterlegen
		saveRecipe(householdId, userPatrickId, {
			title: 'Omas Bauernomelett',
			description: 'Deftiges Omelett mit Kartoffeln und Schnittlauch',
			servings: 4,
			prepTimeMinutes: 25,
			ingredients: [
				{ name: 'Eier', qty: '6 Stück', category: 'milch-kaese-eier' },
				{ name: 'Kartoffeln', qty: '500 g', category: 'obst-gemuese' },
				{ name: 'Schnittlauch', qty: '1 Bund', category: 'obst-gemuese' },
				{ name: 'Speckwürfel', qty: '100 g', category: 'fleisch-wurst' }
			],
			instructions: ['Kartoffeln anbraten', 'Eier verquirlen und darübergeben'],
			tags: ['schnell', 'eier', 'resteverwertung']
		});

		// Einen Artikel bereits offen auf die Einkaufsliste setzen ("Kartoffeln")
		executeShoppingAddDirect(householdId, userPatrickId, [
			{ name: 'Kartoffeln', qty: '1 kg', category: 'obst-gemuese' }
		]);

		// -------------------------------------------------------------------------
		// TEST 1: System-Prompt & Kontext-Prüfung (Sprecher, Mitglieder, Kategorien)
		// -------------------------------------------------------------------------
		console.log('1️⃣ Prüfe System-Prompt & Kontext für Sprecherin Anna...');
		const ctx = getAssistantContext(householdId, userAnnaId);
		assert.strictEqual(ctx.currentUser?.name, 'Anna', 'Aktueller Sprecher muss Anna sein');
		assert.strictEqual(ctx.members.length, 2, 'Beide Haushaltsmitglieder im Kontext');
		assert.ok(
			ctx.taskCategories.some((c) => c.name === 'Haustiere & Hof'),
			'Eigene Aufgaben-Kategorie im Kontext'
		);

		const sysPrompt = buildAssistantSystemPrompt(ctx);
		assert.ok(sysPrompt.includes('Aktuell spricht/schreibt: Anna'), 'Prompt nennt aktuellen Sprecher');
		assert.ok(sysPrompt.includes('Haustiere & Hof'), 'Prompt enthält echte Aufgaben-Kategorien');
		console.log('✅ System-Prompt enthält Sprecher, Mitglieder und echte Kategorien.');

		// -------------------------------------------------------------------------
		// TEST 2: Sprecher-Referenz ("ich"/"für mich") & eigene Aufgaben-Kategorie
		// -------------------------------------------------------------------------
		console.log('2️⃣ Teste KI-Aufgabenerstellung mit Sprecher-Bezug ("für mich") und eigener Kategorie...');
		const taskRes = await processAssistantInput(householdId, userAnnaId, {
			text: 'Trag bitte für mich morgen ein, dass ich Katzenfutter für den Kater kaufe und den Stall ausmiste.'
		});
		console.log('   KI-Antwort:', taskRes.reply);

		const activeTasks = executeTaskList(householdId);
		console.log('   Erstellte Aufgaben:', activeTasks);
		assert.ok(activeTasks.length >= 1, 'Mindestens 1 Aufgabe wurde angelegt');
		const createdTask = activeTasks[0];
		assert.strictEqual(createdTask.assignedUserName, 'Anna', 'Aufgabe muss Sprecherin Anna zugewiesen sein');
		assert.strictEqual(createdTask.categoryName, 'Haustiere & Hof', 'Eigene Haushalts-Kategorie wurde genutzt');
		assert.strictEqual(createdTask.dueDate, ctx.calendar[1].dateStr, 'Fälligkeitsdatum muss morgen sein');
		console.log('✅ Sprecher-Zuordnung ("für mich" -> Anna) & Kategorie-Zuordnung ("Haustiere & Hof") erfolgreich!');

		// -------------------------------------------------------------------------
		// TEST 3: Multi-Turn-Dialog (Konversationsgedächtnis) & Haushaltsrezept-Priorisierung
		// -------------------------------------------------------------------------
		console.log('3️⃣ Teste Multi-Turn-Konversation (Turn 1: Rezeptfrage -> Turn 2: "Ja, trag das heute ein")...');
		const turn1Input = 'Wir haben noch viele Eier übrig, die weg müssen. Was aus unseren Rezepten könnten wir kochen?';
		const turn1Res = await processAssistantInput(householdId, userPatrickId, {
			text: turn1Input
		});
		console.log('   Turn 1 Antwort:', turn1Res.reply);
		assert.ok(
			turn1Res.reply.toLowerCase().includes('bauernomelett') || turn1Res.reply.toLowerCase().includes('omelett'),
			'KI muss das Haushaltsrezept "Omas Bauernomelett" vorschlagen'
		);

		// Turn 2 nimmt nur Bezug auf "das Gericht" aus Turn 1!
		const turn2Input = 'Klingt super! Trag das Gericht bitte für heute in den Essensplan ein und zeig mir die Zutaten-Checkliste.';
		const turn2Res = await processAssistantInput(householdId, userPatrickId, {
			text: turn2Input,
			history: [
				{ role: 'user', text: turn1Input },
				{ role: 'assistant', text: turn1Res.reply }
			]
		});
		console.log('   Turn 2 Antwort:', turn2Res.reply);

		const planToday = getMealPlan(householdId, ctx.todayStr, 1);
		console.log('   Essensplan heute:', planToday);
		assert.strictEqual(planToday.length, 1, 'Heute muss ein Gericht im Essensplan stehen');
		assert.ok(
			planToday[0].title.toLowerCase().includes('omelett'),
			`Erwartet Bauernomelett im Plan, war aber: ${planToday[0].title}`
		);

		const ingCard = turn2Res.cards?.find((c) => c.type === 'ingredients');
		assert.ok(ingCard && ingCard.type === 'ingredients', 'Zutaten-Checklisten-Karte muss vorhanden sein');
		console.log(
			'   Checklisten-Einträge:',
			ingCard.items.map((i) => `${i.name} (selected=${i.selected})`)
		);

		// Prüfe ob Kartoffeln (bereits auf offener Einkaufsliste!) herausgefiltert wurden, um Doppelkäufe zu vermeiden
		const kartoffelItem = ingCard.items.find((i) => i.name.toLowerCase() === 'kartoffeln');
		assert.strictEqual(kartoffelItem, undefined, 'Kartoffeln stehen schon auf der offenen Einkaufsliste und dürfen nicht doppelt vorgeschlagen werden');
		console.log('✅ Multi-Turn-Dialog, Rezept-Einplanung & Dubletten-Filterung erfolgreich!');

		// -------------------------------------------------------------------------
		// TEST 4: Einzel-Endpunkte (extractFromText, categorize, extractRecipe, parseTaskFromText)
		// -------------------------------------------------------------------------
		console.log('4️⃣ Teste Basis-KI-Parser (ai.ts mit systemInstruction)...');
		const extractedItems = await extractFromText('Wir brauchen 2 Packungen Hafermilch und eine Gurke');
		console.log('   extractFromText:', extractedItems);
		assert.ok(extractedItems.length >= 2, 'Mindestens 2 Einkaufsartikel extrahiert');

		const catMap = await categorize(['Apfel', 'Spülmittel']);
		console.log('   categorize:', catMap);
		assert.strictEqual(catMap['Apfel'], 'obst-gemuese');

		const parsedRecipe = await extractRecipe([
			{
				text: 'Schnelle Knoblauch-Spaghetti für 2 Personen (15 Min): 250g Spaghetti in Salzwasser kochen. 3 Zehen Knoblauch in 4 EL Olivenöl anbraten, Nudeln darin schwenken.'
			}
		]);
		console.log('   extractRecipe:', parsedRecipe.title, parsedRecipe.ingredients?.length, 'Zutaten');
		assert.ok(parsedRecipe.title?.toLowerCase().includes('spaghetti'));
		assert.ok((parsedRecipe.ingredients?.length ?? 0) >= 2);

		const singleTask = await parseTaskFromText(
			'Übermorgen Mülltonnen an die Straße stellen für Patrick',
			'2026-10-28',
			{
				currentUserName: 'Anna',
				members: ['Patrick', 'Anna'],
				categories: ['Haus & Haushalt', 'Haustiere & Hof']
			}
		);
		console.log('   parseTaskFromText:', singleTask);
		assert.strictEqual(singleTask.dueDate, '2026-10-30', 'Übermorgen ab 2026-10-28 muss 2026-10-30 sein');
		assert.strictEqual(singleTask.assignedToName, 'Patrick');
		console.log('✅ Alle Basis-KI-Parser arbeiten fehlerfrei!');

		console.log('🎉 ALLE KI-FUNKTIONSTESTS ERFOLGREICH BESTANDEN!');
	} finally {
		// Cleanup
		db.prepare('DELETE FROM task_completions WHERE household_id = ?').run(householdId);
		db.prepare('DELETE FROM tasks WHERE household_id = ?').run(householdId);
		db.prepare('DELETE FROM task_categories WHERE household_id = ?').run(householdId);
		db.prepare('DELETE FROM assistant_undo_snapshots WHERE household_id = ?').run(householdId);
		db.prepare('DELETE FROM meal_plan_entries WHERE household_id = ?').run(householdId);
		db.prepare('DELETE FROM list_items WHERE household_id = ?').run(householdId);
		db.prepare('DELETE FROM products WHERE household_id = ?').run(householdId);
		db.prepare('DELETE FROM recipes WHERE household_id = ?').run(householdId);
		db.prepare('DELETE FROM users WHERE household_id = ?').run(householdId);
		db.prepare('DELETE FROM households WHERE id = ?').run(householdId);
	}
}

runAiFunctionalTests().catch((err) => {
	console.error('❌ KI-Funktionstest fehlgeschlagen:', err);
	process.exit(1);
});
