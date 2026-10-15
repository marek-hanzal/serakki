import { useStudioEntry } from "~/editor-entry/ui/StudioEntry";
import { useHotkey } from "@tanstack/react-hotkeys";
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";

import { useEditorItemSearchOptions } from "~/authoring-form/ui/useEditorItemSearchOptions";
import type { EditorSearchOption } from "~/editor-control/ui/EditorSearchCombobox";
import type { GameConfig } from "~/game-config/type/GameConfig";

export namespace useEditorItemSpotlightController {
	export interface Props {
		readonly enabled: boolean;
		readonly projectId: string;
	}

	export interface Output {
		readonly closeFn: () => void;
		readonly items: GameConfig["itemById"];
		readonly open: boolean;
		readonly options: ReadonlyArray<EditorSearchOption>;
		readonly selectItemFn: (itemUid: string) => void;
		readonly searchFn: (query: string) => readonly string[];
	}
}

/** Owns the Editor-wide item lookup shortcut and canonical detail navigation. */
export const useEditorItemSpotlightController = ({
	enabled,
	projectId,
}: useEditorItemSpotlightController.Props): useEditorItemSpotlightController.Output => {
	const studioEntry = useStudioEntry();

	const router = useRouter();
	const { items, options, searchFn } = useEditorItemSearchOptions();
	const [open, setOpenFn] = useState(false);
	const closeFn = () => setOpenFn(false);
	const selectItemFn = (itemUid: string) => {
		const item = items.get(itemUid);
		if (item === undefined) return;
		closeFn();
		void router.navigate({
			from: studioEntry,
			to: "./editor/items/$itemUid/detail/$sectionId",
			params: {
				projectId,
				itemUid: item.uid,
				sectionId: "identity",
			},
		});
	};

	useHotkey(
		"Mod+Shift+K",
		(event) => {
			if (event.repeat) return;
			setOpenFn(true);
		},
		{
			enabled,
			ignoreInputs: true,
			preventDefault: true,
			stopPropagation: true,
		},
	);

	return {
		closeFn,
		items,
		open,
		options,
		searchFn,
		selectItemFn,
	};
};
