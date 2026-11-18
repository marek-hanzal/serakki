import { RegistryContext, useAtomValue } from "@effect/atom-react";
import { Option } from "effect";
import * as AtomRef from "effect/reactivity/AtomRef";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import {
	useCallback,
	useContext,
	useLayoutEffect,
	useMemo,
	useState,
	useSyncExternalStore,
} from "react";

import { ProjectCatalogAtom } from "~/project-authoring/atom/ProjectCatalogAtom";
import { ProjectCatalogRemovalsAtom } from "~/project-authoring/atom/ProjectCatalogRemovalsAtom";
import { useSectionShortcuts } from "~/ui/ui/useSectionShortcuts";

export namespace useYourGamesCollectionController {
	export type Collection = "games" | "projects";
	export interface Props {
		readonly initialCollection?: Collection;
		readonly blocked: boolean;
		readonly readBlockedFn: () => boolean;
		readonly refreshGamesFn: () => void;
		readonly refreshProjectsFn: () => void;
		readonly uploadFn: () => void;
		readonly removeGameDirectoryFn: (packageId: string) => void;
		readonly importJsonDirectoryFn?: () => void;
		readonly dismissInvalidProjectFn?: (root: string) => void;
		readonly openProjectFolderFn?: (root: string) => void;
	}
	export interface Output {
		readonly collection: Collection;
		readonly readBlockedFn: () => boolean;
		readonly selectCollectionFn: (collection: Collection) => void;
		readonly refreshFn: () => void;
		readonly uploadFn: () => void;
		readonly removeGameDirectoryFn: (packageId: string) => void;
		readonly importJsonDirectoryFn?: () => void;
		readonly dismissInvalidProjectFn?: (root: string) => void;
		readonly openProjectFolderFn?: (root: string) => void;
	}
}

/** Owns one panel visit's controls; accepted catalog operations retain their existing owners. */
export const useYourGamesCollectionController = ({
	initialCollection = "games",
	blocked,
	readBlockedFn,
	refreshGamesFn,
	refreshProjectsFn,
	uploadFn,
	removeGameDirectoryFn,
	importJsonDirectoryFn,
	dismissInvalidProjectFn,
	openProjectFolderFn,
}: useYourGamesCollectionController.Props): useYourGamesCollectionController.Output => {
	const registry = useContext(RegistryContext);
	const catalog = useAtomValue(ProjectCatalogAtom);
	const snapshot = Option.getOrUndefined(AsyncResult.value(catalog));
	const [selection] = useState(() =>
		AtomRef.make<{
			readonly collection: useYourGamesCollectionController.Collection;
		}>({
			collection: initialCollection,
		}),
	);
	const readSelectionFn = useCallback(
		() => selection.value,
		[
			selection,
		],
	);
	const subscribeFn = useCallback(
		(notifyFn: () => void) => selection.subscribe(notifyFn),
		[
			selection,
		],
	);
	const visit = useSyncExternalStore(subscribeFn, readSelectionFn, readSelectionFn);
	const owner = useMemo(
		() => ({
			active: false,
		}),
		[
			readBlockedFn,
			refreshGamesFn,
			refreshProjectsFn,
			uploadFn,
			removeGameDirectoryFn,
			importJsonDirectoryFn,
			dismissInvalidProjectFn,
			openProjectFolderFn,
		],
	);
	useLayoutEffect(() => {
		owner.active = true;
		return () => {
			owner.active = false;
		};
	}, [
		owner,
	]);
	const admitsFn = () => owner.active && selection.value === visit && !readBlockedFn();
	const selectCollectionFn = (collection: useYourGamesCollectionController.Collection) => {
		if (!admitsFn() || collection === visit.collection) return;
		selection.set({
			collection,
		});
	};
	useSectionShortcuts({
		enabled: !blocked,
		options: [
			{
				shortcut: "g",
				collection: "games",
			},
			{
				shortcut: "e",
				collection: "projects",
			},
		] as const,
		onSelectFn: (option) => selectCollectionFn(option.collection),
	});
	const admitsInvalidRowFn = (root: string) => {
		if (!admitsFn() || visit.collection !== "projects" || snapshot === undefined) return false;
		// A rendered row grants consent only for that canonical publication, including after panel round trips.
		const live = Option.getOrUndefined(AsyncResult.value(registry.get(ProjectCatalogAtom)));
		return (
			live === snapshot &&
			!registry.get(ProjectCatalogRemovalsAtom).dismissedProjectRoots.has(root) &&
			snapshot.projects.some(
				(candidate) => candidate.type === "invalid" && candidate.root === root,
			)
		);
	};
	return {
		collection: visit.collection,
		readBlockedFn: () => !admitsFn(),
		selectCollectionFn,
		refreshFn: () => {
			if (!admitsFn()) return;
			if (visit.collection === "games") refreshGamesFn();
			else refreshProjectsFn();
		},
		uploadFn: () => {
			if (admitsFn() && visit.collection === "games") uploadFn();
		},
		removeGameDirectoryFn: (packageId) => {
			if (admitsFn() && visit.collection === "games") removeGameDirectoryFn(packageId);
		},
		importJsonDirectoryFn:
			importJsonDirectoryFn === undefined
				? undefined
				: () => {
						if (admitsFn() && visit.collection === "projects") importJsonDirectoryFn();
					},
		dismissInvalidProjectFn:
			dismissInvalidProjectFn === undefined
				? undefined
				: (root) => {
						if (admitsInvalidRowFn(root)) dismissInvalidProjectFn(root);
					},
		openProjectFolderFn:
			openProjectFolderFn === undefined
				? undefined
				: (root) => {
						if (admitsInvalidRowFn(root)) openProjectFolderFn(root);
					},
	};
};
