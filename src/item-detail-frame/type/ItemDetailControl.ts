import type { Effect } from "effect";
import type * as Atom from "effect/reactivity/Atom";
import type { readItemDetailRemovalFn } from "~/item-detail-read/fn/readItemDetailRemovalFn";

export namespace ItemDetailControl {
	export type Target =
		| {
				readonly kind: "runtime";
				readonly itemId: string;
				readonly origin: HTMLElement | null;
				/** Automatic following keeps the open Detail's scroll instead of realigning to Lines. */
				readonly preserveScroll?: boolean;
				/** Terminal facts retained for presentation, never a live gameplay owner. */
				readonly removal?: readItemDetailRemovalFn.Snapshot;
		  }
		| {
				readonly kind: "definition";
				readonly itemUid: string;
				readonly origin: HTMLElement | null;
		  };

	export type State =
		| {
				readonly phase: "closed";
		  }
		| {
				readonly phase: "entering";
				readonly target: Target;
				readonly generation: number;
		  }
		| {
				readonly phase: "open";
				readonly target: Target;
				readonly generation: number;
		  }
		| {
				readonly phase: "exiting";
				readonly target: Target;
				readonly generation: number;
				readonly restoreFocus: boolean;
				readonly exitDelayMs: number;
		  };

	export interface CloseProps {
		readonly restoreFocus?: boolean;
		readonly exitDelayMs?: number;
	}

	export interface OpenProps {
		readonly itemId: string;
		readonly origin?: HTMLElement | null;
	}

	export interface OpenDefinitionProps {
		readonly itemUid: string;
		readonly origin?: HTMLElement | null;
	}
}

/** Canvas-local owner for one exact Item Detail modal. */
export interface ItemDetailControl {
	/** True only while this exact Game's Detail owner is committed. */
	readonly isCurrentFn: () => boolean;
	/** Retained content may submit only for this exact live target and modal generation. */
	readonly isTargetCurrentFn: (target: ItemDetailControl.Target, generation: number) => boolean;
	/** Reads and observes canonical admission before React publishes its projection. */
	readonly readPhaseFn: () => ItemDetailControl.State["phase"];
	readonly subscribeFn: (notifyFn: () => void) => () => void;
	readonly state: ItemDetailControl.State;
	readonly openItemDetailFx: (
		props: ItemDetailControl.OpenProps,
	) => Effect.Effect<boolean, never, never>;
	readonly openItemDefinitionDetailFx: (
		props: ItemDetailControl.OpenDefinitionProps,
	) => Effect.Effect<boolean, never, never>;
	readonly closeAtom: Atom.AtomResultFn<ItemDetailControl.CloseProps | undefined, void, never>;
	readonly closeFx: (props?: ItemDetailControl.CloseProps) => Effect.Effect<void, never, never>;
	readonly completeEnterFx: (generation: number) => Effect.Effect<void, never, never>;
	readonly completeExitFx: (generation: number) => Effect.Effect<void, never, never>;
}
