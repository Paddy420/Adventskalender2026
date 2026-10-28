export interface IngredientItem {
	id: string;
	name: string;
	amount?: string;
	unit?: string;
	category?: string;
	selected: boolean;
}

export interface AssistantIngredientsCard {
	type: 'ingredients';
	id: string;
	title?: string;
	items: IngredientItem[];
	submitted?: boolean;
}

export interface DayChange {
	date: string;
	dayName?: string;
	fromDish?: string;
	toDish?: string;
	note?: string;
	isSkipped?: boolean;
}

export interface AssistantRescheduleCard {
	type: 'reschedule';
	id: string;
	summary?: string;
	changes: DayChange[];
	undoId?: string;
	undone?: boolean;
}

export interface RecipeDraft {
	id?: string;
	title: string;
	description?: string;
	servings?: number;
	prepTimeMinutes?: number | null;
	ingredients: Array<{
		name: string;
		amount?: string;
		unit?: string;
		category?: string;
	}>;
	instructions?: string[];
	tags?: string[];
	notes?: string;
}

export interface AssistantRecipeCard {
	type: 'recipe';
	id: string;
	recipe: RecipeDraft;
	saved?: boolean;
	scheduledDate?: string;
	undoId?: string;
}

export interface AssistantActionCard {
	type: 'action';
	id: string;
	actionType: string;
	description: string;
	details?: unknown;
	undoId?: string;
	undone?: boolean;
}

export type AssistantCard =
	| AssistantIngredientsCard
	| AssistantRescheduleCard
	| AssistantRecipeCard
	| AssistantActionCard;

export interface ChatMessage {
	id: string;
	role: 'user' | 'assistant' | 'system';
	text: string;
	timestamp: number;
	status?: 'pending' | 'sending' | 'done' | 'error';
	audioBlob?: Blob;
	cards?: AssistantCard[];
	undoId?: string;
	undone?: boolean;
	isSpeaking?: boolean;
}

export interface AssistantApiResponse {
	reply: string;
	transcript?: string | null;
	undoId?: string | null;
	actions?: Array<{
		type: string;
		description?: string;
		details?: unknown;
	}>;
	cards?: AssistantCard[];
	error?: string;
}
