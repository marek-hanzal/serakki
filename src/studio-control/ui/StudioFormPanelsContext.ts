import { createContext } from "react";

export namespace StudioFormPanelsContext {
	/** One UI visit; object identity admits descendants only to their current parent. */
	export interface Slot {
		readonly panelId: string;
		readonly depth: number;
		readonly kind: "list" | "entry";
		readonly label: string;
	}

	export type Destination = "closed" | "list" | "entry" | "detail";

	export interface Value {
		readonly title: string;
		readonly active: readonly Slot[];
		readonly exiting: readonly Slot[];
		readonly targets: ReadonlyMap<number, HTMLDivElement>;
		readonly isCurrentFn: (slot: Slot | undefined) => boolean;
		readonly navigateFn: (
			panelId: string,
			listDepth: number,
			parent: Slot | undefined,
			destination: Destination,
			labels: {
				readonly list: string;
				readonly entry: string;
			},
		) => boolean;
		readonly returnToFn: (origin: Slot, target: Slot | undefined) => void;
		readonly rebaseFn: (origin: Slot) => boolean;
		readonly retireFn: (panelId: string) => void;
		readonly completeExitFn: (panelId: string, depth: number) => void;
	}
}

/** Presentation visits and DOM slots; draft values and render content stay with their controls. */
export const StudioFormPanelsContext = createContext<StudioFormPanelsContext.Value | undefined>(
	undefined,
);
