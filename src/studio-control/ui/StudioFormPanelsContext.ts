import { createContext } from "react";

export namespace StudioFormPanelsContext {
	export interface Value {
		readonly activePanelId: string | undefined;
		readonly childOpen: boolean;
		readonly exitingPanelId: string | undefined;
		readonly completeChildExitFn: (panelId: string) => void;
		readonly target: HTMLDivElement | null;
		readonly childTarget: HTMLDivElement | null;
		readonly navigateFn: (panelId: string, depth: 0 | 1 | 2) => void;
		readonly retireFn: (panelId: string) => void;
	}
}

/** Presentation intent and DOM slots; panel content stays with its owning form control. */
export const StudioFormPanelsContext = createContext<StudioFormPanelsContext.Value | undefined>(
	undefined,
);
