import { use, useCallback, useLayoutEffect, useMemo, useSyncExternalStore } from "react";
import { RegistryContext } from "@effect/atom-react";
import { type ParsedLocation, resolvePath, useRouter } from "@tanstack/react-router";
import { Cause, Effect, Exit, Option } from "effect";
import * as AtomRef from "effect/reactivity/AtomRef";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { useEditorShellNavigation } from "~/authoring-shell/ui/EditorShell";
import { useStudioEntry } from "~/editor-entry/ui/StudioEntry";
import { deleteEditorResourceFx } from "~/resource-authoring/fx/deleteEditorResourceFx";
import { readSettledAsyncResultErrorFx } from "~/ui/fx/readSettledAsyncResultErrorFx";

export namespace useEditorResourceDeleteController {
	export interface Props {
		readonly project: ProjectPayloadSchema.Type;
		readonly resourceUid: IdSchema.Type;
		readonly type: ResourceTypeSchema.Type;
		readonly canDelete: boolean;
		readonly buildReturnTargetFn: () => ParsedLocation;
	}
	export interface Output {
		readonly confirming: boolean;
		readonly deleting: boolean;
		readonly error: unknown;
		readonly openFn: () => void;
		readonly cancelFn: () => void;
		readonly confirmFn: () => Promise<void>;
	}
}

/** Confirms one resource deletion; accepted persistence survives its detail's retired continuation. */
export const useEditorResourceDeleteController = ({
	project,
	resourceUid,
	type,
	canDelete,
	buildReturnTargetFn,
}: useEditorResourceDeleteController.Props): useEditorResourceDeleteController.Output => {
	const registry = use(RegistryContext);
	const router = useRouter();
	const navigation = useEditorShellNavigation();
	const studioEntry = useStudioEntry();
	const owner = useMemo(
		() => ({
			active: false,
			releaseFn: (): void => undefined,
			state: AtomRef.make<{
				readonly confirming: boolean;
				readonly result: AsyncResult.AsyncResult<void, unknown>;
			}>({
				confirming: false,
				result: AsyncResult.initial(),
			}),
		}),
		[
			project,
			resourceUid,
			type,
			canDelete,
			buildReturnTargetFn,
			router,
			navigation.enabled,
			studioEntry,
		],
	);
	const readResultFn = useCallback(
		() => owner.state.value,
		[
			owner,
		],
	);
	const subscribeResultFn = useCallback(
		(listenerFn: () => void) => owner.state.subscribe(listenerFn),
		[
			owner,
		],
	);
	const state = useSyncExternalStore(subscribeResultFn, readResultFn, readResultFn);
	useLayoutEffect(() => {
		owner.active = true;
		return () => {
			owner.active = false;
			owner.releaseFn();
		};
	}, [
		owner,
	]);
	const isCurrentFn = useCallback(() => {
		if (!owner.active || !navigation.enabled || !navigation.canNavigateFn()) return false;
		if (registry.get(EditorProjectAtom(project.projectId)) !== project) return false;
		if (
			!project.resources.some(
				(resource) => resource.uid === resourceUid && resource.type === type,
			)
		)
			return false;
		const visual = type === "artwork" || type === "image";
		const routeId = resolvePath(
			studioEntry,
			`./${type === "image" ? "images" : type}/$resourceUid/${visual ? "detail/delete" : "$sectionId"}`,
			"preserve",
		);
		return router
			.matchRoutes(router.state.location)
			.some(
				(match) =>
					match.routeId === routeId &&
					"projectId" in match.params &&
					match.params.projectId === project.projectId &&
					"resourceUid" in match.params &&
					match.params.resourceUid === resourceUid &&
					(visual ||
						("sectionId" in match.params && match.params.sectionId === "delete")),
			);
	}, [
		owner,
		navigation,
		registry,
		project,
		resourceUid,
		type,
		studioEntry,
		router,
	]);
	const openFn = useCallback(() => {
		if (!isCurrentFn() || !canDelete || owner.state.value !== state || state.confirming) return;
		owner.state.set({
			confirming: true,
			result: AsyncResult.initial(),
		});
	}, [
		isCurrentFn,
		canDelete,
		owner,
		state,
	]);
	const cancelFn = useCallback(() => {
		if (!isCurrentFn() || owner.state.value !== state || state.result.waiting) return;
		owner.state.set({
			confirming: false,
			result: AsyncResult.initial(),
		});
	}, [
		isCurrentFn,
		owner,
		state,
	]);
	const confirmFn = useCallback(async () => {
		if (
			!isCurrentFn() ||
			!canDelete ||
			owner.state.value !== state ||
			!state.confirming ||
			state.result.waiting
		)
			return;
		const pending = {
			confirming: true,
			result: AsyncResult.initial<void, unknown>(true),
		};
		// The dialog snapshot owns same-tick admission; old Cancel/Confirm cannot borrow a reopened dialog.
		owner.state.set(pending);
		try {
			const exit = await RendererRuntime.runPromiseExit(
				deleteEditorResourceFx({
					projectId: project.projectId,
					expectedRevision: project.revision,
					resourceUid,
					onDeletedFn: async () => {
						if (!isCurrentFn()) return;
						const origin = router.history.location;
						const target = buildReturnTargetFn();
						let active = true;
						// History retains captured blockers across awaits, even after their unregistration.
						const stopFn = router.history.block({
							enableBeforeUnload: false,
							blockerFn: ({ nextLocation }) =>
								nextLocation.href === target.publicHref &&
								(!active || !isCurrentFn() || router.history.location !== origin),
						});
						const releaseFn = () => {
							active = false;
							stopFn();
						};
						owner.releaseFn = releaseFn;
						try {
							await router.commitLocation({
								...target,
								replace: true,
							});
						} finally {
							releaseFn();
						}
					},
				}).pipe(Effect.asVoid),
			);
			if (isCurrentFn())
				owner.state.set({
					confirming: true,
					result: AsyncResult.fromExit(exit),
				});
			else if (
				Exit.isFailure(exit) &&
				!Cause.hasInterruptsOnly(exit.cause) &&
				Option.isNone(readExactCauseFailureFn(exit.cause))
			)
				console.error("Retired resource deletion failed.", exit.cause);
		} finally {
			// Retirement releases this claim without publishing its outcome into a successor.
			if (owner.state.value === pending)
				owner.state.set({
					confirming: false,
					result: AsyncResult.initial(),
				});
		}
	}, [
		canDelete,
		state,
		buildReturnTargetFn,
		project,
		resourceUid,
		owner,
		isCurrentFn,
		router,
	]);
	return {
		confirming: state.confirming,
		deleting: state.result.waiting,
		error: RendererRuntime.runSync(readSettledAsyncResultErrorFx(state.result)),
		openFn,
		cancelFn,
		confirmFn,
	};
};
