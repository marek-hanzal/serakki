export namespace GameMenuControl {
	export type Phase = "closed" | "entering" | "open" | "exiting";
	export type Panel = "settings" | "cheats";

	export type Action = "load" | "save" | "save-and-exit" | "hard-reset" | "main-menu" | Panel;
}

/** Synchronous game-menu intent plus transition completion at the game-shell boundary. */
export interface GameMenuControl {
	readonly phase: GameMenuControl.Phase;
	readonly activeAction: GameMenuControl.Action | null;
	/** Reads and observes canonical menu admission before React publishes its projection. */
	readonly readPhaseFn: () => GameMenuControl.Phase;
	readonly isInteractionBlockedFn: () => boolean;
	readonly subscribeFn: (notifyFn: () => void) => () => void;
	readonly openFn: () => void;
	/** Host pause must reopen an exiting menu without cancelling an accepted action. */
	readonly openForSystemPauseFn: () => void;
	readonly closeFn: () => void;
	readonly toggleFn: () => void;
	readonly beginActionFn: (action: GameMenuControl.Action) => boolean;
	readonly completeActionFn: (action: GameMenuControl.Action) => void;
	/** Completes only this rendered phase transition; stale callbacks are rejected. */
	readonly completeEnterFn: () => boolean;
	readonly completeExitFn: () => boolean;
}
