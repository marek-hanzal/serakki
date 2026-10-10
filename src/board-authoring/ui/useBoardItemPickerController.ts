import { useEditorItemSearchOptions } from "~/authoring-form/ui/useEditorItemSearchOptions";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { EditorSearchOption } from "~/editor-control/ui/EditorSearchCombobox";

export namespace useBoardItemPickerController {
	export interface Props {
		readonly onCloseFn: () => void;
		readonly onSelectFn: (itemUid: string) => void;
	}

	export interface Output {
		readonly items: GameConfig["itemById"];
		readonly options: ReadonlyArray<EditorSearchOption>;
		readonly selectItemFn: (itemUid: string) => void;
		readonly searchFn: (query: string) => readonly string[];
	}
}

/** Owns item selection for an authored board. */
export const useBoardItemPickerController = ({
	onCloseFn,
	onSelectFn,
}: useBoardItemPickerController.Props): useBoardItemPickerController.Output => {
	const { items, options, searchFn } = useEditorItemSearchOptions();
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
