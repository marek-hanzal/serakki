import type { ActionMenuOption } from "~/ui/type/ActionMenuOption";

/** One creation category; only its final options may append an authored entry. */
export interface StudioCollectionAddGroup
	extends Omit<ActionMenuOption, "onSelectFn" | "selected"> {
	readonly options: readonly ActionMenuOption[];
}
