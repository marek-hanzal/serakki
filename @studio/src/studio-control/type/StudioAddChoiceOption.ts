import type { ReactNode } from "react";

/** One choice offered by an add menu: it appends that kind of entry when selected. */
export interface StudioAddChoiceOption {
	readonly id: string;
	readonly label: string;
	readonly description: string;
	readonly icon: ReactNode;
	readonly disabled?: boolean;
	readonly selected?: boolean;
	readonly onSelectFn: () => void | boolean | Promise<boolean>;
}
