export interface ListItem {
	id: string;
	name: string;
	qty: string;
	category: string;
	checked: boolean;
	checkedAt: number | null;
	createdBy: string | null;
	createdAt: number;
	updatedAt: number;
}

export interface Product {
	name: string;
	category: string;
	timesBought: number;
	timesAdded?: number;
	lastBoughtAt: number | null;
	isStaple?: boolean;
	intervalDays?: number | null;
	defaultQty?: string;
	hidden?: boolean;
}

export interface RecipeIngredient {
	name: string;
	qty?: string;
	unit?: string;
	category?: string;
}

export interface Recipe {
	id: string;
	householdId: string;
	title: string;
	description: string;
	sourceUrl: string;
	servings: number;
	prepTimeMinutes: number | null;
	ingredients: RecipeIngredient[];
	instructions: string[];
	notes: string;
	tags: string[];
	lastCookedAt: number | null;
	cookedCount?: number;
	createdBy: string | null;
	createdAt: number;
	updatedAt: number;
}

export interface MealPlanEntry {
	id: string;
	householdId: string;
	dateStr: string; // 'YYYY-MM-DD'
	mealType: 'dinner' | 'lunch' | 'any';
	title: string;
	recipeId: string | null;
	recipe?: {
		id: string;
		title: string;
		ingredients: RecipeIngredient[];
	} | null;
	isLeftover: boolean;
	isSkipped: boolean;
	note: string;
	cooked: boolean;
	createdBy: string | null;
	createdAt: number;
	updatedAt: number;
}

export type Op =
	| { type: 'add'; id: string; name: string; qty?: string; category?: string; at: number }
	| { type: 'update'; id: string; name?: string; qty?: string; category?: string; at: number }
	| { type: 'check'; id: string; checked: boolean; at: number }
	| { type: 'delete'; id: string; at: number };

export interface ListState {
	items: ListItem[];
	products: Product[];
}

export interface ParsedItem {
	name: string;
	qty?: string;
	category?: string;
}

export interface TaskCategory {
	id: string;
	householdId: string;
	name: string;
	icon: string;
	sortOrder: number;
	createdAt: number;
}

export type TaskRecurrenceType = 'once' | 'sliding' | 'fixed' | 'seasonal';
export type TaskRecurrenceUnit = 'days' | 'weeks' | 'months' | 'years';

export interface Task {
	id: string;
	householdId: string;
	categoryId: string;
	title: string;
	notes: string;
	assignedTo: string | null;
	dueDate: string | null; // 'YYYY-MM-DD'
	recurrenceType: TaskRecurrenceType;
	recurrenceInterval: number | null;
	recurrenceUnit: TaskRecurrenceUnit | null;
	seasonalMonth: number | null; // 1-12
	seasonalDay: number | null; // 1-31
	isCompleted: boolean;
	completedAt: number | null;
	completedBy: string | null;
	deleted: boolean;
	createdBy: string | null;
	createdAt: number;
	updatedAt: number;
	category?: TaskCategory;
	assignedUserName?: string | null;
	dueStatus?: 'overdue' | 'today' | 'this_week' | 'later' | 'none';
	completionId?: string;
}

export interface TaskCompletion {
	id: string;
	completionId?: string;
	taskId: string;
	householdId: string;
	categoryId?: string;
	category?: TaskCategory;
	title?: string;
	taskTitle?: string;
	isCompleted?: boolean;
	completedBy: string | null;
	completedByName?: string | null;
	completedAt: number;
	dueDateAtCompletion: string | null;
	dueDate?: string | null;
	recurrenceType?: TaskRecurrenceType;
	recurrenceInterval?: number | null;
	recurrenceUnit?: TaskRecurrenceUnit | null;
	notes: string;
}
