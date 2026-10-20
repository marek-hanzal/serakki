import { useStudioEntry } from "~/editor-entry/ui/useStudioEntry";
import { useHotkey } from "@tanstack/react-hotkeys";
import { useRouter } from "@tanstack/react-router";
import { useLayoutEffect, useMemo, useSyncExternalStore } from "react";
import { useEditorItemSearchOptions } from "~/authoring-form/ui/useEditorItemSearchOptions";
import type { EditorSearchOption } from "~/editor-control/type/EditorSearchOption";
import type { GameConfig } from "~/game-config/type/GameConfig";

import * as AtomRef from "effect/reactivity/AtomRef";

export namespace useEditorItemSpotlightController {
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
		readonly options: ReadonlyArray<EditorSearchOption>;
		readonly selectItemFn: (itemUid: string) => void;
		readonly searchFn: (query: string) => readonly string[];
	}
}

/** Owns the Editor-wide item lookup shortcut and canonical detail navigation. */
export const useEditorItemSpotlightController = ({
	canNavigateFn,
	enabled,
	projectId,
}: useEditorItemSpotlightController.Props): useEditorItemSpotlightController.Output => {
	const studioEntry = useStudioEntry();

	const router = useRouter();
	const { items, options, searchFn } = useEditorItemSearchOptions();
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
		studioEntry,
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
	const canOpenFn = () =>
		owner.active &&
		enabled &&
		canNavigateFn() &&
		router.state.status !== "pending" &&
		router.state.matches.some(
			(match) =>
				match.routeId === studioEntry &&
				"projectId" in match.params &&
				match.params.projectId === projectId,
		);
	const closeFn = () => {
		if (owner.active) owner.open.set(false);
	};
	const selectItemFn = (itemUid: string) => {
		if (!owner.open.value || !canOpenFn()) return;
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
