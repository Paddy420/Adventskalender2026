import { db } from '../src/lib/server/db.ts';
import { subscribe } from '../src/lib/server/events.ts';
import {
	processAssistantInput,
	undoLastAction,
	executeShoppingAddDirect
} from '../src/lib/server/assistant-actions.ts';
import { getState } from '../src/lib/server/list.ts';
import { randomUUID } from 'node:crypto';

async function runPhase4Tests() {
	console.log('🚀 Starte Phase 4 Integration & Multi-Client Tests...');

	const testHouseholdId = 'test-phase4-' + randomUUID().slice(0, 8);
	const testUserId = 'test-user-' + randomUUID().slice(0, 8);

	// Setup Haushalt & User
	db.prepare('INSERT INTO households (id, name, created_at) VALUES (?, ?, ?)').run(
		testHouseholdId,
		'Phase 4 Haushalt',
		Date.now()
	);
	db.prepare(
		'INSERT INTO users (id, household_id, name, username, password_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)'
	).run(testUserId, testHouseholdId, 'Tester4', 'user4_' + Date.now(), 'hash', Date.now());

	console.log('✅ Test-Haushalt initialisiert:', testHouseholdId);

	// -------------------------------------------------------------
	// TEST TASK 4.3: Multi-Client SSE Synchronisation
	// -------------------------------------------------------------
	console.log('📡 Teste Task 4.3: Multi-Client SSE Live-Sync...');
	const clientAEvents: string[] = [];
	const clientBEvents: string[] = [];

	const unsubA = subscribe(testHouseholdId, (ev) => {
		clientAEvents.push(ev);
	});
	const unsubB = subscribe(testHouseholdId, (ev) => {
		clientBEvents.push(ev);
	});

	// Führe eine Assistent-Aktion aus (Client A)
	const addInput = 'Füge 500g Pasta und Olivenöl zur Einkaufsliste hinzu.';
	const assistantRes = await processAssistantInput(testHouseholdId, testUserId, { text: addInput });

	// Überprüfe, ob beide Clients die Events empfangen haben
	console.log('Client A empfangene Events:', clientAEvents);
	console.log('Client B empfangene Events:', clientBEvents);

	if (!clientBEvents.includes('changed') || !clientBEvents.includes('list')) {
		throw new Error('Multi-Client SSE Event wurde nicht an Client B zugestellt!');
	}
	console.log('✅ Task 4.3 bestanden: Beide Clients erhalten sofortige SSE-Sync-Signale!');

	unsubA();
	unsubB();

	// -------------------------------------------------------------
	// TEST TASK 4.2: Interaktive Zutaten-Checkliste
	// -------------------------------------------------------------
	console.log('📋 Teste Task 4.2: Interaktive Zutaten-Checkliste...');
	// Anfrage nach Zutaten für ein Gericht
	const recipeQuery = 'Welche Zutaten brauche ich für Lasagne?';
	const recipeRes = await processAssistantInput(testHouseholdId, testUserId, { text: recipeQuery });

	console.log('Antwort:', recipeRes.reply);
	const ingCard = recipeRes.cards?.find((c) => c.type === 'ingredients');
	if (!ingCard || ingCard.type !== 'ingredients' || !ingCard.items.length) {
		throw new Error('Keine Zutaten-Checklisten-Karte im Assistant-Ergebnis gefunden!');
	}

	console.log(`Zutaten-Karte generiert mit ${ingCard.items.length} Zutaten:`);
	for (const i of ingCard.items) {
		console.log(`  - [x] ${i.name} (${i.amount || ''})`);
	}

	if (ingCard.items.length < 3) {
		throw new Error('Zu wenige Zutaten in der Checkliste');
	}

	// Simulation: Nutzer wählt 2 Zutaten AB und behält z. B. die ersten 3 Zutaten
	const totalCount = ingCard.items.length;
	const selectedItems = ingCard.items.slice(0, Math.min(3, totalCount));
	const deselectedItems = ingCard.items.slice(Math.min(3, totalCount));

	console.log(
		`Nutzer wählt ${deselectedItems.length} ab und klickt auf "${selectedItems.length} Zutaten hinzufügen"...`
	);

	// Client sendet die Auswahl via direkter Aktionsausführung
	const addSelectedRes = executeShoppingAddDirect(
		testHouseholdId,
		testUserId,
		selectedItems.map((i) => ({ name: i.name, qty: i.amount, category: i.category }))
	);

	const currentList = getState(testHouseholdId);
	const itemNamesOnList = currentList.items.map((i) => i.name.toLowerCase());

	console.log('Aktuelle Einkaufsliste:', currentList.items.map((i) => i.name));

	// Prüfe: Die ausgewählten Zutaten sind auf der Liste
	for (const sel of selectedItems) {
		if (!itemNamesOnList.some((n) => n.includes(sel.name.toLowerCase()))) {
			throw new Error(`Ausgewählte Zutat "${sel.name}" fehlt auf der Einkaufsliste!`);
		}
	}

	// Prüfe: Die abgewählten Zutaten sind NICHT auf der Liste
	for (const desel of deselectedItems) {
		if (itemNamesOnList.some((n) => n === desel.name.toLowerCase())) {
			throw new Error(`Abgewählte Zutat "${desel.name}" sollte NICHT auf der Liste sein!`);
		}
	}
	console.log('✅ Task 4.2 bestanden: Nur exakt die vom Nutzer ausgewählten Zutaten wurden hinzugefügt!');

	// -------------------------------------------------------------
	// TEST: Edge Cases & Robustheit
	// -------------------------------------------------------------
	console.log('🛡️ Teste Edge Cases...');

	// Edge Case 1: Dialekt / Umgangssprache
	const dialectRes = await processAssistantInput(testHouseholdId, testUserId, {
		text: 'Mir brauche noch 6 Eier un a bissl Mehl'
	});
	const listAfterDialect = getState(testHouseholdId);
	const namesAfter = listAfterDialect.items.map((i) => i.name.toLowerCase());
	if (!namesAfter.some((n) => n.includes('ei')) || !namesAfter.some((n) => n.includes('mehl'))) {
		throw new Error('Umgangssprache / Dialekt wurde nicht erkannt!');
	}
	console.log('✅ Dialekt-Eingabe erfolgreich verarbeitet.');

	// Edge Case 2: Undo der ausgewählten Zutaten
	if (addSelectedRes.undoId) {
		const undoRes = undoLastAction(testHouseholdId, addSelectedRes.undoId);
		if (!undoRes.ok) throw new Error('Undo fehlgeschlagen');
		console.log('✅ Undo der hinzugefügten Zutaten erfolgreich.');
	}

	// Cleanup
	db.prepare('DELETE FROM assistant_undo_snapshots WHERE household_id = ?').run(testHouseholdId);
	db.prepare('DELETE FROM meal_plan_entries WHERE household_id = ?').run(testHouseholdId);
	db.prepare('DELETE FROM list_items WHERE household_id = ?').run(testHouseholdId);
	db.prepare('DELETE FROM products WHERE household_id = ?').run(testHouseholdId);
	db.prepare('DELETE FROM recipes WHERE household_id = ?').run(testHouseholdId);
	db.prepare('DELETE FROM sessions WHERE user_id = ?').run(testUserId);
	db.prepare('DELETE FROM users WHERE household_id = ?').run(testHouseholdId);
	db.prepare('DELETE FROM households WHERE id = ?').run(testHouseholdId);

	console.log('🎉 Alle Phase 4 Integrationstests erfolgreich bestanden!');
}

runPhase4Tests().catch((e) => {
	console.error('❌ Phase 4 Test fehlgeschlagen:', e);
	process.exit(1);
});
