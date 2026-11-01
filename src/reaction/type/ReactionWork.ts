/** Diagnostic work counts for completed Reaction phases; never persisted gameplay state. */
export interface ReactionWork {
	readonly evaluations: number;
	readonly attempts: number;
	readonly waves: number;
	readonly rejections: number;
}
