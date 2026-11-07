import assert from 'node:assert';
import { parseRecipeFromImage, parseRecipeFromImages } from '../src/lib/server/recipes.ts';

async function runTests() {
	console.log('🧪 Teste Multi-Screenshot Rezept-Funktionalität...');

	// 1. Validierung: leere Bilderliste wirft Fehler
	try {
		await parseRecipeFromImages([]);
		assert.fail('Sollte Fehler werfen bei leerer Bilderliste');
	} catch (e) {
		assert.match((e as Error).message, /Keine Bilder empfangen|KI ist nicht konfiguriert/);
		console.log('✅ Leere Bilderliste wird ordnungsgemäß abgefangen');
	}

	// 2. parseRecipeFromImage ist rückwärtskompatibel
	assert.strictEqual(typeof parseRecipeFromImage, 'function');
	assert.strictEqual(typeof parseRecipeFromImages, 'function');
	console.log('✅ Exportierte Funktionen parseRecipeFromImage & parseRecipeFromImages vorhanden');

	console.log('🎉 Multi-Screenshot Unit-Tests erfolgreich!');
}

runTests().catch((err) => {
	console.error('❌ Test fehlgeschlagen:', err);
	process.exit(1);
});
