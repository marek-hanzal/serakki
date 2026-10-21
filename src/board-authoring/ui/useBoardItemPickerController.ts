import { useStudioItemSearchOptions } from "~/authoring-form/ui/useStudioItemSearchOptions";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { StudioSearchOption } from "~/studio-control/type/StudioSearchOption";

export namespace useBoardItemPickerController {
	export interface Props {
		readonly onCloseFn: () => void;
		readonly onSelectFn: (itemUid: string) => void;
	}

	export interface Output {
		readonly items: GameConfig["itemById"];
		readonly options: ReadonlyArray<StudioSearchOption>;
		readonly selectItemFn: (itemUid: string) => void;
		readonly searchFn: (query: string) => readonly string[];
	}
}

/** Owns item selection for an authored board. */
export const useBoardItemPickerController = ({
	onCloseFn,
	onSelectFn,
}: useBoardItemPickerController.Props): useBoardItemPickerController.Output => {
	const { items, options, searchFn } = useStudioItemSearchOptions();
	const selectItemFn = (itemUid: string) => {
		const option = options.find((option) => option.id === itemUid);
		if (option === undefined) return;
		onSelectFn(itemUid);
		onCloseFn();
	};

	return {
		items,
		options,
		searchFn,
		selectItemFn,
	};
};
