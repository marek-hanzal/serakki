export type GameMenuPhase = "closed" | "entering" | "open" | "exiting";

export type GameMenuAction =
	| "load"
	| "save"
	| "save-and-exit"
	| "hard-reset"
	| "main-menu"
	| "settings"
	| "cheats";

/** Synchronous game-menu intent plus transition completion at the game-shell boundary. */
export interface GameMenuControl {
	readonly phase: GameMenuPhase;
	readonly activeAction: GameMenuAction | null;
	/** Reads and observes canonical menu admission before React publishes its projection. */
	readonly readPhaseFn: () => GameMenuPhase;
	readonly subscribeFn: (notifyFn: () => void) => () => void;
	readonly openFn: () => void;
	/** Host pause must reopen an exiting menu without cancelling an accepted action. */
	readonly openForSystemPauseFn: () => void;
	readonly closeFn: () => void;
	readonly toggleFn: () => void;
	readonly beginActionFn: (action: GameMenuAction) => boolean;
	readonly completeActionFn: (action: GameMenuAction) => void;
	/** Completes only this rendered phase transition; stale callbacks are rejected. */
	readonly completeEnterFn: () => boolean;
	readonly completeExitFn: () => boolean;
}
