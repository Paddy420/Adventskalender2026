import { db } from '../src/lib/server/db.ts';
import { getBerlinDateInfo, getAssistantContext, buildAssistantSystemPrompt } from '../src/lib/server/assistant-context.ts';
import {
	processAssistantInput,
	undoLastAction,
	executeShoppingAddDirect,
	executeRecipeSaveDirect
} from '../src/lib/server/assistant-actions.ts';
import { saveMealPlanEntry, getMealPlan } from '../src/lib/server/mealplan.ts';
import { getState } from '../src/lib/server/list.ts';
import { randomUUID } from 'node:crypto';

async function runTests() {
	console.log('🚀 Starte Tests für Phase 2 (Backend KI-Engine & Actions)...');

	// 1. Test Household & User anlegen
	const testHouseholdId = 'test-household-' + randomUUID().slice(0, 8);
	const testUserId = 'test-user-' + randomUUID().slice(0, 8);

	db.prepare('INSERT INTO households (id, name, created_at) VALUES (?, ?, ?)').run(
		testHouseholdId,
		'Test Haushalt',
		Date.now()
	);
	db.prepare(
		'INSERT INTO users (id, household_id, name, username, password_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)'
	).run(testUserId, testHouseholdId, 'Tester', 'testuser_' + Date.now(), 'hash', Date.now());

	console.log('✅ Test-Haushalt erstellt:', testHouseholdId);

	// 2. Test Context-Sammler
	const dateInfo = getBerlinDateInfo();
	console.log(`📅 Datum: ${dateInfo.todayStr} (${dateInfo.weekday}, ${dateInfo.timeStr})`);
	if (!dateInfo.todayStr || !dateInfo.weekday || dateInfo.calendar.length !== 14) {
		throw new Error('Fehler bei getBerlinDateInfo()');
	}

	const ctx = getAssistantContext(testHouseholdId);
	const prompt = buildAssistantSystemPrompt(ctx);
	if (!prompt.includes(dateInfo.todayStr) || !prompt.includes('AKTUELLE ZEIT & KALENDER')) {
		throw new Error('Fehler bei buildAssistantSystemPrompt()');
	}
	console.log('✅ Task 2.1 Context-Sammler & Prompt erfolgreich.');

	// 3. Vorbereitung für Task 4.1: Essensplan mit 4 Tagen anlegen
	// Mi: Lasagne, Do: Gemüsesuppe, Fr: Lachs, Sa: Burger
	const wed = dateInfo.calendar.find((c) => c.weekday === 'Mittwoch')?.dateStr;
	const thu = dateInfo.calendar.find((c) => c.weekday === 'Donnerstag')?.dateStr;
	const fri = dateInfo.calendar.find((c) => c.weekday === 'Freitag')?.dateStr;
	const sat = dateInfo.calendar.find((c) => c.weekday === 'Samstag')?.dateStr;

	if (!wed || !thu || !fri || !sat) {
		throw new Error('Wochentage im Kalender nicht gefunden');
	}

	saveMealPlanEntry(testHouseholdId, testUserId, { dateStr: wed, title: 'Lasagne' });
	saveMealPlanEntry(testHouseholdId, testUserId, { dateStr: thu, title: 'Gemüsesuppe' });
	saveMealPlanEntry(testHouseholdId, testUserId, { dateStr: fri, title: 'Lachs' });
	saveMealPlanEntry(testHouseholdId, testUserId, { dateStr: sat, title: 'Burger' });

	console.log(`Initialer Plan: Mi(${wed})=Lasagne, Do(${thu})=Gemüsesuppe, Fr(${fri})=Lachs, Sa(${sat})=Burger`);

	// 4. Test Task 2.2 / 4.1: Komplexes Verschiebeszenario mit Gemini 3.8 Flash
	console.log('🤖 Rufe Assistent mit Verschiebeszenario auf...');
	const rescheduleInput =
		'Am Mittwoch gehen wir Pizza essen, deshalb verschiebt sich der Plan um einen Tag. Freitag sind wir bei Freunden.';

	const res1 = await processAssistantInput(testHouseholdId, testUserId, { text: rescheduleInput });
	console.log('Antwort:', res1.reply);
	console.log('UndoId:', res1.undoId);
	console.log('Karten:', res1.cards?.map((c) => c.type));

	const planAfter = getMealPlan(testHouseholdId, wed, 5);
	const mapAfter = new Map(planAfter.map((p) => [p.dateStr, p]));

	console.log('Plan nach Verschiebung:');
	for (const p of planAfter) {
		console.log(`  ${p.dateStr}: ${p.title} (skipped: ${p.isSkipped})`);
	}

	// Verifikation Task 4.1:
	// Mi = Pizza, Do = bisheriges Mi-Gericht (Lasagne), Fr = Freunde, Sa = bisheriges Do-Gericht (Gemüsesuppe)
	const wedEntry = mapAfter.get(wed);
	const thuEntry = mapAfter.get(thu);
	const friEntry = mapAfter.get(fri);
	const satEntry = mapAfter.get(sat);

	if (!wedEntry?.title.toLowerCase().includes('pizza')) {
		throw new Error(`Erwartet Mi=Pizza, aber war: ${wedEntry?.title}`);
	}
	if (!thuEntry?.title.toLowerCase().includes('lasagne')) {
		throw new Error(`Erwartet Do=Lasagne, aber war: ${thuEntry?.title}`);
	}
	if (!friEntry?.title.toLowerCase().includes('freunden')) {
		throw new Error(`Erwartet Fr=Freunde, aber war: ${friEntry?.title}`);
	}
	if (!satEntry?.title.toLowerCase().includes('gemüsesuppe')) {
		throw new Error(`Erwartet Sa=Gemüsesuppe, aber war: ${satEntry?.title}`);
	}
	console.log('✅ Task 4.1 Verschiebekaskade exakt wie gefordert!');

	// 5. Test Undo für den Essensplan
	console.log('↩️ Teste Undo für Essensplan...');
	if (!res1.undoId) throw new Error('Kein UndoId zurückgegeben');
	const undoRes = undoLastAction(testHouseholdId, res1.undoId);
	console.log('Undo Ergebnis:', undoRes);

	const planRestored = getMealPlan(testHouseholdId, wed, 4);
	const mapRestored = new Map(planRestored.map((p) => [p.dateStr, p]));

	if (mapRestored.get(wed)?.title !== 'Lasagne') {
		throw new Error(`Undo fehlgeschlagen: Mi sollte Lasagne sein, ist ${mapRestored.get(wed)?.title}`);
	}
	if (mapRestored.get(thu)?.title !== 'Gemüsesuppe') {
		throw new Error(`Undo fehlgeschlagen: Do sollte Gemüsesuppe sein, ist ${mapRestored.get(thu)?.title}`);
	}
	if (mapRestored.get(fri)?.title !== 'Lachs') {
		throw new Error(`Undo fehlgeschlagen: Fr sollte Lachs sein, ist ${mapRestored.get(fri)?.title}`);
	}
	if (mapRestored.get(sat)?.title !== 'Burger') {
		throw new Error(`Undo fehlgeschlagen: Sa sollte Burger sein, ist ${mapRestored.get(sat)?.title}`);
	}
	console.log('✅ Undo für Essensplan hat 100% den Originalzustand wiederhergestellt!');

	// 6. Test Einkaufsliste hinzufügen via Sprache/Text
	console.log('🛒 Teste Einkaufsliste hinzufügen mit KI...');
	const shopRes = await processAssistantInput(testHouseholdId, testUserId, {
		text: 'Pack 1 Liter Milch, 500g Tomaten und Butter auf die Einkaufsliste.'
	});
	console.log('Antwort:', shopRes.reply);
	console.log('UndoId:', shopRes.undoId);

	const listState = getState(testHouseholdId);
	const names = listState.items.map((i) => i.name.toLowerCase());
	console.log('Artikel auf Liste:', listState.items.map((i) => `${i.name} (${i.qty})`));

	if (!names.some((n) => n.includes('milch'))) throw new Error('Milch nicht auf Liste');
	if (!names.some((n) => n.includes('tomate'))) throw new Error('Tomaten nicht auf Liste');
	if (!names.some((n) => n.includes('butter'))) throw new Error('Butter nicht auf Liste');
	console.log('✅ Artikel erfolgreich über KI auf die Liste gesetzt!');

	// 7. Test Einkaufsliste abhaken
	console.log('✔️ Teste Einkaufsliste abhaken mit KI...');
	const toggleRes = await processAssistantInput(testHouseholdId, testUserId, {
		text: 'Wir haben die Milch schon gekauft, hake sie ab.'
	});
	console.log('Antwort:', toggleRes.reply);

	const listState2 = getState(testHouseholdId);
	const milchItem = listState2.items.find((i) => i.name.toLowerCase().includes('milch'));
	if (!milchItem?.checked) {
		throw new Error('Milch wurde nicht abgehakt!');
	}
	console.log('✅ Milch erfolgreich über KI abgehakt!');

	// 8. Test Direkte Aktionen (für Card-Buttons)
	console.log('⚡ Teste direkte Aktionen (executeShoppingAddDirect & executeRecipeSaveDirect)...');
	const directAdd = executeShoppingAddDirect(testHouseholdId, testUserId, [
		{ name: 'Basilikum', qty: '1 Bund', category: 'obst-gemuese' }
	]);
	if (!directAdd.actions?.some((a) => a.type === 'shopping_add')) {
		throw new Error('executeShoppingAddDirect fehlgeschlagen');
	}

	const directRecipe = executeRecipeSaveDirect(testHouseholdId, testUserId, {
		title: 'Pesto Genovese',
		description: 'Frisches Basilikumpesto',
		servings: 4,
		prepTimeMinutes: 15,
		ingredients: [{ name: 'Basilikum', amount: '2 Bünde', category: 'obst-gemuese' }],
		instructions: ['Alles mörsern']
	});
	if (!directRecipe.ok || !directRecipe.recipe?.id) {
		throw new Error('executeRecipeSaveDirect fehlgeschlagen');
	}
	console.log('✅ Direkte Aktions-Ausführungen erfolgreich.');

	// Aufräumen (Kindtabellen zuerst)
	db.prepare('DELETE FROM assistant_undo_snapshots WHERE household_id = ?').run(testHouseholdId);
	db.prepare('DELETE FROM meal_plan_entries WHERE household_id = ?').run(testHouseholdId);
	db.prepare('DELETE FROM list_items WHERE household_id = ?').run(testHouseholdId);
	db.prepare('DELETE FROM products WHERE household_id = ?').run(testHouseholdId);
	db.prepare('DELETE FROM recipes WHERE household_id = ?').run(testHouseholdId);
	db.prepare('DELETE FROM sessions WHERE user_id = ?').run(testUserId);
	db.prepare('DELETE FROM users WHERE household_id = ?').run(testHouseholdId);
	db.prepare('DELETE FROM households WHERE id = ?').run(testHouseholdId);

	console.log('🎉 Alle Phase 2 Backend Tests erfolgreich bestanden!');
}

runTests().catch((e) => {
	console.error('❌ Test fehlgeschlagen:', e);
	process.exit(1);
});
