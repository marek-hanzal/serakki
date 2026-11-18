import type { ReactNode } from "react";

export interface ActionMenuOption {
	readonly id: string;
	readonly label: string;
	readonly description: string;
	readonly icon: ReactNode;
	readonly disabled?: boolean;
	readonly selected?: boolean;
	readonly onSelectFn: () => void | boolean | Promise<boolean>;
}
