import { useHotkey } from "@tanstack/react-hotkeys";
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { useStudioItemSearchOptions } from "~studio/authoring-form/ui/useStudioItemSearchOptions";
import { useStudioProjectRoute } from "~studio/authoring-shell/ui/useStudioProjectRoute";
import type { StudioSearchOption } from "~studio/studio-control/type/StudioSearchOption";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { GameConfig } from "~/game-config/type/GameConfig";

export namespace useStudioItemSpotlightController {
	export interface Props {
		readonly canNavigateFn: () => boolean;
		readonly enabled: boolean;
		readonly projectId: string;
	}

	export interface Output {
		readonly closeFn: () => void;
		readonly items: GameConfig["itemById"];
		readonly open: boolean;
		readonly options: ReadonlyArray<StudioSearchOption<IdSchema.Type>>;
		readonly selectItemFn: (itemUid: IdSchema.Type) => void;
		readonly searchFn: (query: string) => readonly IdSchema.Type[];
	}
}

/** Owns the Studio-wide item lookup shortcut and canonical detail navigation. */
export const useStudioItemSpotlightController = ({
	canNavigateFn,
	enabled,
	projectId,
}: useStudioItemSpotlightController.Props): useStudioItemSpotlightController.Output => {
	const router = useRouter();
	const { items, options, searchFn } = useStudioItemSearchOptions();
	// The popup belongs to one project while its shortcut is eligible.
	const [openProject, setOpenProjectFn] = useState<string>();
	if (!enabled && openProject !== undefined) setOpenProjectFn(undefined);
	const open = enabled && openProject === projectId;
	const project = useStudioProjectRoute(projectId);
	// The lookup also waits out same-project loads: it opens over a settled page only.
	const canOpenFn = () =>
		enabled &&
		canNavigateFn() &&
		router.state.status !== "pending" &&
		project.ownsFn();
	const closeFn = () => setOpenProjectFn(undefined);
	const selectItemFn = (itemUid: IdSchema.Type) => {
		if (!open || !canOpenFn()) return;
		const item = items.get(itemUid);
		if (item === undefined) return;
		closeFn();
		void router.navigate({
			to: "/studio/$projectId/items/$itemUid/detail/$sectionId",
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
			if (event.repeat || !canOpenFn()) return;
			setOpenProjectFn(projectId);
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
