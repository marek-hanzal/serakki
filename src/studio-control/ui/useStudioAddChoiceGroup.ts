import { useCallback, useState } from "react";
import type { StudioCollectionAddGroup } from "~/studio-control/type/StudioCollectionAddGroup";
import type { ActionMenuOption } from "~/ui/type/ActionMenuOption";

export namespace useStudioAddChoiceGroup {
	export interface Props {
		readonly options: readonly ActionMenuOption[];
		readonly groups?: readonly StudioCollectionAddGroup[];
	}
	export interface Output {
		readonly options: readonly ActionMenuOption[];
		readonly title?: string;
		readonly choosingGroup: boolean;
		readonly canGoBack: boolean;
		readonly resetFn: () => void;
	}
}

/** A creation category is local presentation state; final-choice admission stays with its host. */
export const useStudioAddChoiceGroup = ({
	options,
	groups,
}: useStudioAddChoiceGroup.Props): useStudioAddChoiceGroup.Output => {
	const [groupId, setGroupIdFn] = useState<string>();
	const group = groups?.find(({ id }) => id === groupId);
	const resetFn = useCallback(() => setGroupIdFn(undefined), []);
	return {
		options:
			groups !== undefined && group === undefined
				? groups.map(({ options: choices, ...entry }) => ({
						...entry,
						disabled: entry.disabled || choices.every((option) => option.disabled),
						onSelectFn: () => setGroupIdFn(entry.id),
					}))
				: (group?.options ?? options),
		title: group?.label,
		choosingGroup: groups !== undefined && group === undefined,
		canGoBack: group !== undefined,
		resetFn,
	};
};
