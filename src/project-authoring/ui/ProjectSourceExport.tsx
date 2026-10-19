import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { Tx } from "~/translation/ui/Tx";
import { RegistryContext, useAtomSet, useAtomValue } from "@effect/atom-react";
import { resolvePath, useRouter } from "@tanstack/react-router";
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { useEditorShellNavigation } from "~/authoring-shell/ui/EditorShell";
import { useStudioEntry } from "~/editor-entry/ui/StudioEntry";
import { Cause, Effect, Exit, Option } from "effect";
import * as Atom from "effect/reactivity/Atom";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { FolderOutput } from "lucide-react";
import { use, useCallback, useLayoutEffect, useMemo } from "react";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { EditorProjectTransfer } from "~/project-authoring/service/EditorProjectTransfer";
import { LinkButton } from "~/ui/ui/LinkButton";
import { readSettledAsyncResultErrorFx } from "~/ui/fx/readSettledAsyncResultErrorFx";

// One native destination picker remains admitted across UI snapshot and route replacement.
const exportProjectSourceAtom = RendererCommandRuntime.fn(
	({
		projectId,
		identity,
		isCurrentFn,
	}: {
		readonly projectId: string;
		readonly identity: object;
		readonly isCurrentFn: () => boolean;
	}) =>
		Effect.flatMap(
			Effect.serviceOption(EditorProjectTransfer),
			(transfer) =>
				Option.getOrUndefined(transfer)?.exportJsonDirectoryFx?.(projectId) ??
				Effect.fail(
					new ProjectRepositoryError({
						operation: "export-json-directory",
						message: "Exporting project source is unavailable in this Editor.",
					}),
				),
		).pipe(
			// Keep the exact operation Exit with its request; a fresh UI lease cannot inherit its error.
			Effect.exit,
			Effect.tap((exit) =>
				Effect.sync(() => {
					if (
						Exit.isFailure(exit) &&
						!isCurrentFn() &&
						!Cause.hasInterruptsOnly(exit.cause) &&
						Option.isNone(readExactCauseFailureFn(exit.cause))
					)
						console.error("Retired project source export failed.", exit.cause);
				}),
			),
			Effect.map((exit) => ({
				identity,
				exit,
			})),
		),
).pipe(Atom.keepAlive);

/** Owns portable project export independently from Editor Build artifact publication. */
export const ProjectSourceExport = ({ projectId }: { readonly projectId: string }) => {
	const transfer = Option.getOrUndefined(
		RendererRuntime.runSync(Effect.serviceOption(EditorProjectTransfer)),
	);
	const project = useEditorProject();
	const router = useRouter();
	const registry = use(RegistryContext);
	const navigation = useEditorShellNavigation();
	const studioEntry = useStudioEntry();
	const owner = useMemo(
		() => ({
			active: false,
			identity: {},
		}),
		[
			project,
			projectId,
			router,
			navigation.enabled,
			studioEntry,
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
	const exportResult = useAtomValue(exportProjectSourceAtom);
	const runExportFn = useAtomSet(exportProjectSourceAtom);
	const ownResult =
		!exportResult.waiting &&
		AsyncResult.isSuccess(exportResult) &&
		exportResult.value.identity === owner.identity
			? AsyncResult.fromExit(exportResult.value.exit)
			: AsyncResult.initial();
	// The command bridge's own failure remains fatal even when this UI did not initiate the transfer.
	const commandError = RendererRuntime.runSync(readSettledAsyncResultErrorFx(exportResult));
	const error = commandError ?? RendererRuntime.runSync(readSettledAsyncResultErrorFx(ownResult));
	const exportSourceFn = useCallback(() => {
		if (
			!owner.active ||
			!navigation.enabled ||
			!navigation.canNavigateFn() ||
			registry.get(EditorProjectAtom(projectId)) !== project
		)
			return;
		if (registry.get(exportProjectSourceAtom).waiting) return;
		if (
			!router
				.matchRoutes(router.state.location)
				.some(
					(match) =>
						match.routeId ===
							resolvePath(studioEntry, "./project/detail/$sectionId", "preserve") &&
						"projectId" in match.params &&
						match.params.projectId === projectId,
				)
		)
			return;
		runExportFn({
			projectId,
			identity: owner.identity,
			isCurrentFn: () => owner.active,
		});
	}, [
		runExportFn,
		owner,
		navigation,
		registry,
		projectId,
		project,
		router,
		studioEntry,
	]);

	if (transfer?.exportJsonDirectoryFx === undefined) return null;
	return (
		<div className="grid max-w-sm justify-items-end gap-1">
			<LinkButton
				data-action="export project"
				className="inline-flex items-center gap-1.5 text-sm"
				data-ui="EditorProjectExport"
				disabled={exportResult.waiting}
				cursorIntent={exportResult.waiting ? "progress" : undefined}
				onClick={exportSourceFn}
			>
				<FolderOutput className="size-4" />
				<Tx label="Export" />
			</LinkButton>
			{error === undefined ? null : (
				<p
					className="max-w-full text-right text-xs text-danger"
					data-ui="EditorProjectExportError"
				>
					{error.message}
				</p>
			)}
		</div>
	);
};
