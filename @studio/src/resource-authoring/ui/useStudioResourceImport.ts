import { RegistryContext, useAtomSet, useAtomValue } from "@effect/atom-react";
import * as Atom from "effect/reactivity/Atom";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { use, useMemo, useRef, type ChangeEventHandler, type RefObject } from "react";

import { RendererCommandRuntime } from "~/renderer/atom/RendererCommandRuntime";
import { RendererRuntime } from "~/renderer/service/RendererRuntime";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";
import { useRouteVisit } from "~studio/authoring-shell/ui/useRouteVisit";
import type { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";
import { importStudioResourcesFx } from "~studio/resource-authoring/fx/importStudioResourcesFx";
import { readSettledAsyncResultErrorFx } from "~/primitive/fx/readSettledAsyncResultErrorFx";

export namespace useStudioResourceImport {
	export interface Props {
		readonly projectId: string;
		readonly type: Exclude<ResourceTypeSchema.Type, "material">;
		readonly isImportBlockedFn?: () => boolean;
	}
	export interface Output {
		readonly filesInputRef: RefObject<HTMLInputElement | null>;
		readonly importDisabled: boolean;
		readonly importError?: unknown;
		readonly importedCount?: number;
		readonly importPending: boolean;
		readonly isImportPendingFn: () => boolean;
		readonly onFilesChangeFn: ChangeEventHandler<HTMLInputElement>;
		readonly openFilesImportFn: () => void;
	}
}

const readImportRouteFn = (
	type: useStudioResourceImport.Props["type"],
	projectId: string,
): useRouteVisit.Route => {
	switch (type) {
		case "artwork":
			return {
				path: "/studio/$projectId/artwork/",
				params: {
					projectId,
				},
			};
		case "image":
			return {
				path: "/studio/$projectId/images/",
				params: {
					projectId,
				},
			};
		case "music":
		case "sfx":
			return {
				path: "/studio/$projectId/audio/$audioType/",
				params: {
					projectId,
					audioType: type,
				},
			};
		default:
			return type satisfies never;
	}
};

/** Owns the resource catalog's file import; accepted imports retain their Effect-owned settlement. */
export const useStudioResourceImport = ({
	projectId,
	type,
	isImportBlockedFn,
}: useStudioResourceImport.Props): useStudioResourceImport.Output => {
	const registry = use(RegistryContext);
	const navigation = useStudioShellNavigation();
	const importBlocked = isImportBlockedFn?.() ?? false;
	const filesInputRef = useRef<HTMLInputElement>(null);
	// Command presentation belongs to this project visit, never to a successor library.
	const commandAtom = useMemo(
		() =>
			RendererCommandRuntime.fn(
				(files: ReadonlyArray<File>) =>
					importStudioResourcesFx({
						files,
						projectId,
						type,
					}),
				{
					concurrent: false,
				},
			).pipe(Atom.setIdleTTL(0)),
		[
			projectId,
			type,
		],
	);
	const result = useAtomValue(commandAtom);
	const importFn = useAtomSet(commandAtom);
	const isImportPendingFn = () => registry.get(commandAtom).waiting;
	const ownsVisitFn = useRouteVisit({
		enabled: navigation.enabled,
		canNavigateFn: navigation.canNavigateFn,
		route: readImportRouteFn(type, projectId),
	});
	const canImportFn = () => ownsVisitFn() && !isImportBlockedFn?.() && !isImportPendingFn();
	const openFilesImportFn = () => {
		const input = filesInputRef.current;
		if (input === null || !canImportFn()) return;
		input.click();
	};
	const onFilesChangeFn: ChangeEventHandler<HTMLInputElement> = (event) => {
		const input = event.currentTarget;
		const files = Array.from(input.files ?? []);
		input.value = "";
		if (!canImportFn() || files.length === 0) return;
		importFn(files);
	};
	return {
		filesInputRef,
		importDisabled: !navigation.enabled || importBlocked || result.waiting,
		importPending: result.waiting,
		isImportPendingFn,
		importError: RendererRuntime.runSync(readSettledAsyncResultErrorFx(result)),
		importedCount:
			AsyncResult.isSuccess(result) && !result.waiting
				? result.value.resourceUids.length
				: undefined,
		onFilesChangeFn,
		openFilesImportFn,
	};
};
