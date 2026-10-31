import { db } from '../src/lib/server/db.ts';
import { getBerlinDateInfo, getAssistantContext, buildAssistantSystemPrompt } from '../src/lib/server/assistant-context.ts';
import { getSuggestedRecipes, syncRecipeLastCooked, saveMealPlanEntry, setMealPlanEntryCooked, getTodayStr, addDaysToStr } from '../src/lib/server/mealplan.ts';
import { saveRecipe, listRecipes } from '../src/lib/server/recipes.ts';

console.log('🧪 Teste Mealplan-Historie & Rezept-Sortierung...');

const householdId = 'test-hh-' + Math.random().toString(36).slice(2, 8);
const userId = 'test-user-' + Math.random().toString(36).slice(2, 8);

db.prepare('INSERT INTO households (id, name, created_at) VALUES (?, ?, ?)').run(householdId, 'Test HH', Date.now());
db.prepare('INSERT INTO users (id, household_id, name, username, password_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
	userId, householdId, 'Max', 'max_' + Math.random().toString(36).slice(2, 8), 'hash', Date.now()
);

// 1. Prüfe getBerlinDateInfo & Kalender
const dateInfo = getBerlinDateInfo();
if (!dateInfo.pastCalendar || dateInfo.pastCalendar.length !== 21) {
	throw new Error(`pastCalendar sollte 21 Tage haben, hat: ${dateInfo.pastCalendar?.length}`);
}
const yesterday = dateInfo.pastCalendar[dateInfo.pastCalendar.length - 1];
if (yesterday.relativeLabel !== 'gestern') {
	throw new Error(`Letzter vergangener Tag sollte 'gestern' sein, war: ${yesterday.relativeLabel}`);
}
console.log('✅ pastCalendar & relative Labels korrekt.');

// 2. Rezepte und Essensplan-Historie anlegen
const r1 = saveRecipe(householdId, userId, { title: 'Spaghetti Bolognese' });
const r2 = saveRecipe(householdId, userId, { title: 'Kartoffelsuppe' });
const r3 = saveRecipe(householdId, userId, { title: 'Pizza Margherita' });

const today = getTodayStr();
const yesterdayStr = addDaysToStr(today, -1);
const lastWeekStr = addDaysToStr(today, -7);

// Trage Gerichte in die Vergangenheit ein und markiere sie als gekocht
const m1 = saveMealPlanEntry(householdId, userId, {
	dateStr: yesterdayStr,
	title: 'Spaghetti Bolognese',
	recipeId: r1.id
});
setMealPlanEntryCooked(householdId, m1.id, true);

const m2 = saveMealPlanEntry(householdId, userId, {
	dateStr: lastWeekStr,
	title: 'Kartoffelsuppe',
	recipeId: r2.id
});
setMealPlanEntryCooked(householdId, m2.id, true);

// 3. Prüfe Assistant Context & Prompt
const ctx = getAssistantContext(householdId, userId);
if (!ctx.pastMealPlan || ctx.pastMealPlan.length < 2) {
	throw new Error(`pastMealPlan sollte vergangene Einträge enthalten, hat: ${ctx.pastMealPlan?.length}`);
}

const prompt = buildAssistantSystemPrompt(ctx);
if (!prompt.includes('RÜCKBLICK: ESSENSPLAN & GEKOCHTE MAHLZEITEN')) {
	throw new Error('Prompt enthält nicht die Rückblick-Sektion!');
}
if (!prompt.includes('Spaghetti Bolognese') || !prompt.includes('Kartoffelsuppe')) {
	throw new Error('Prompt enthält die vergangenen Gerichte nicht!');
}
if (!prompt.includes('1x gekocht')) {
	throw new Error('Prompt enthält nicht die Kochanzahl der Rezepte!');
}
console.log('✅ Assistant Context & Prompt enthalten die vollständige Mahlzeiten-Historie.');

// 4. Prüfe getSuggestedRecipes Scoring
// r1 wurde gestern gekocht -> sollte drastisch bestraft werden
// r2 wurde vor 7 Tagen gekocht
// r3 wurde noch nie gekocht
const suggestions = getSuggestedRecipes(householdId, 10);
const firstSuggestion = suggestions[0];
if (firstSuggestion.id === r1.id) {
	throw new Error('Gestern gekochtes Gericht (r1) darf NICHT an erster Stelle der Vorschläge sein!');
}
console.log('✅ Smarte Rezeptideen schließen gestern Gekochtes aus. Erster Vorschlag:', firstSuggestion.title);

console.log('🎉 ALLE TESTS ERFOLGREICH BESTANDEN!');
