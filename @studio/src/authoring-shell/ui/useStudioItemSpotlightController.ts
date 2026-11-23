import { useHotkey } from "@tanstack/react-hotkeys";
import { useRouter } from "@tanstack/react-router";
import { useLayoutEffect, useMemo, useSyncExternalStore } from "react";
import { useStudioItemSearchOptions } from "~studio/authoring-form/ui/useStudioItemSearchOptions";
import { useStudioProjectRoute } from "~studio/authoring-shell/ui/useStudioProjectRoute";
import type { StudioSearchOption } from "~studio/studio-control/type/StudioSearchOption";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { GameConfig } from "~/game-config/type/GameConfig";

import * as AtomRef from "effect/reactivity/AtomRef";

export namespace useStudioItemSpotlightController {
	export interface Props {
		readonly canNavigateFn: () => boolean;
		readonly enabled: boolean;
		readonly projectId: string;
	}

	export interface Output {
		readonly closeFn: () => void;
		readonly isOpenFn: () => boolean;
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
	// A project visit and its shortcut eligibility own one popup; preemption retires old callbacks.
	const owner = useMemo(() => {
		const open = AtomRef.make(false);
		return {
			active: false,
			open,
			readOpenFn: () => open.value,
			subscribeFn: (notifyFn: () => void) => open.subscribe(notifyFn),
		};
	}, [
		projectId,
		router,
		enabled,
	]);
	useLayoutEffect(() => {
		owner.active = true;
		return () => {
			owner.active = false;
		};
	}, [
		owner,
	]);
	const open = useSyncExternalStore(owner.subscribeFn, owner.readOpenFn, owner.readOpenFn);
	const project = useStudioProjectRoute(projectId);
	// The lookup also waits out same-project loads: it opens over a settled page only.
	const canOpenFn = () =>
		owner.active &&
		enabled &&
		canNavigateFn() &&
		router.state.status !== "pending" &&
		project.ownsFn();
	const closeFn = () => {
		if (owner.active) owner.open.set(false);
	};
	const selectItemFn = (itemUid: IdSchema.Type) => {
		if (!owner.open.value || !canOpenFn()) return;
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
			owner.open.set(true);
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
		isOpenFn: owner.readOpenFn,
		items,
		open,
		options,
		searchFn,
		selectItemFn,
	};
};
