import { RegistryContext, useAtomSet, useAtomValue } from "@effect/atom-react";
import { resolvePath, useRouter } from "@tanstack/react-router";
import * as Atom from "effect/reactivity/Atom";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { isMatching } from "ts-pattern";
import {
	use,
	useLayoutEffect,
	useMemo,
	useRef,
	type ChangeEventHandler,
	type RefObject,
} from "react";

import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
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

/** Owns the resource catalog's picker lease; accepted imports retain their Effect-owned settlement. */
export const useStudioResourceImport = ({
	projectId,
	type,
	isImportBlockedFn,
}: useStudioResourceImport.Props): useStudioResourceImport.Output => {
	const registry = use(RegistryContext);
	const router = useRouter();
	const studioEntry = useStudioEntry();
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
	const owner = useMemo(
		(): {
			active: boolean;
			pickerInput: HTMLInputElement | null;
		} => ({
			active: false,
			pickerInput: null,
		}),
		[
			projectId,
			type,
			router,
			studioEntry,
			navigation.enabled,
			importBlocked,
		],
	);
	useLayoutEffect(() => {
		owner.active = true;
		return () => {
			owner.active = false;
			owner.pickerInput = null;
		};
	}, [
		owner,
	]);
	const canImportFn = () => {
		if (
			// biome-ignore lint/plugin/review-long-condition: Import admission combines live ownership, navigation permission, caller policy and an idle import so a stale callback cannot start a write.
			!owner.active ||
			!navigation.enabled ||
			!navigation.canNavigateFn() ||
			isImportBlockedFn?.() ||
			isImportPendingFn()
		)
			return false;
		const fullPath = resolvePath(
			studioEntry,
			`./${type === "image" ? "images" : type}/`,
			"preserve",
		);
		return router.matchRoutes(router.state.location).some((route) =>
			isMatching(
				{
					fullPath,
					params: {
						projectId,
					},
				},
				route,
			),
		);
	};
	const openFilesImportFn = () => {
		const input = filesInputRef.current;
		if (input === null || !canImportFn()) return;
		owner.pickerInput = input;
		input.click();
	};
	const onFilesChangeFn: ChangeEventHandler<HTMLInputElement> = (event) => {
		const input = event.currentTarget;
		const files = Array.from(input.files ?? []);
		input.value = "";
		const ownsSelection = owner.pickerInput === input;
		owner.pickerInput = null;
		// React can reuse the input and deliver an old pick to the new handler after replacement.
		if (!ownsSelection || !canImportFn() || files.length === 0) return;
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
