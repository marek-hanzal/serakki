import { use, useCallback, useMemo } from "react";
import { RegistryContext, useAtomRef } from "@effect/atom-react";
import { useRouter } from "@tanstack/react-router";
import { Cause, Effect, Exit, Option } from "effect";
import * as AtomRef from "effect/reactivity/AtomRef";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { readExactCauseFailureFn } from "~/effect-cause/fn/readExactCauseFailureFn";
import { RendererRuntime } from "~/renderer/service/RendererRuntime";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";
import { useStudioReturnNavigation } from "~studio/authoring-shell/ui/useStudioReturnNavigation";
import { useRouteVisit } from "~studio/authoring-shell/ui/useRouteVisit";
import { readGameResourceUsagesFn } from "~studio/game-config-resource/fn/readGameResourceUsagesFn";
import { readStudioResourceListTargetFn } from "~studio/resource-authoring/fn/readStudioResourceListTargetFn";
import { deleteStudioResourceFx } from "~studio/resource-authoring/fx/deleteStudioResourceFx";
import { readSettledAsyncResultErrorFx } from "~/primitive/fx/readSettledAsyncResultErrorFx";

export namespace useStudioResourceDeleteController {
	export interface Props {
		readonly resourceUid: IdSchema.Type;
		readonly type: Exclude<ResourceTypeSchema.Type, "material">;
	}
	export interface Output {
		/** Saved project uses of the resource UID, including wrongly typed references. */
		readonly usages: ReadonlyArray<readGameResourceUsagesFn.Usage>;
		readonly confirming: boolean;
		readonly deleting: boolean;
		readonly error: unknown;
		readonly openFn: () => void;
		readonly cancelFn: () => void;
		readonly confirmFn: () => Promise<void>;
	}
}

const readDeleteRouteFn = (
	type: useStudioResourceDeleteController.Props["type"],
	projectId: string,
	resourceUid: IdSchema.Type,
): useRouteVisit.Route => {
	switch (type) {
		case "artwork":
			return {
				path: "/studio/$projectId/artwork/$resourceUid/detail/delete",
				params: {
					projectId,
					resourceUid,
				},
			};
		case "image":
			return {
				path: "/studio/$projectId/images/$resourceUid/detail/delete",
				params: {
					projectId,
					resourceUid,
				},
			};
		case "music":
		case "sfx":
			return {
				path: "/studio/$projectId/audio/$audioType/$resourceUid/$sectionId",
				params: {
					projectId,
					audioType: type,
					resourceUid,
					sectionId: "delete",
				},
			};
		default:
			return type satisfies never;
	}
};

/**
 * Confirms one resource deletion; accepted persistence survives its detail's retired continuation.
 * Any use blocks an Artwork or Image deletion, while an Audio deletion also removes its assignments.
 */
export const useStudioResourceDeleteController = ({
	resourceUid,
	type,
}: useStudioResourceDeleteController.Props): useStudioResourceDeleteController.Output => {
	const project = useStudioProject();
	const registry = use(RegistryContext);
	const router = useRouter();
	const navigation = useStudioShellNavigation();
	const usages = useMemo(
		() =>
			readGameResourceUsagesFn(project.config).filter(
				(usage) => usage.resourceUid === resourceUid,
			),
		[
			project.config,
			resourceUid,
		],
	);
	const canDelete = type === "music" || type === "sfx" || usages.length === 0;
	const owner = useMemo(
		() => ({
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
			router,
			navigation.enabled,
		],
	);
	const state = useAtomRef(owner.state);
	const ownsVisitFn = useRouteVisit({
		enabled: navigation.enabled,
		canNavigateFn: navigation.canNavigateFn,
		route: readDeleteRouteFn(type, project.projectId, resourceUid),
	});
	const ownsSourceFn = useCallback(
		() =>
			ownsVisitFn() &&
			registry.get(StudioProjectAtom(project.projectId)) === project &&
			project.resources.some(
				(resource) => resource.uid === resourceUid && resource.type === type,
			),
		[
			ownsVisitFn,
			registry,
			project,
			resourceUid,
			type,
		],
	);
	const { isCurrentFn, returnFn } = useStudioReturnNavigation({
		owner,
		ownsSourceFn,
	});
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
			// biome-ignore lint/plugin/review-long-condition: Confirmation requires the same live owner and confirmation state, delete authority and an idle request before consuming the action.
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
				deleteStudioResourceFx({
					projectId: project.projectId,
					expectedRevision: project.revision,
					resourceUid,
					onDeletedFn: async () => {
						if (!isCurrentFn()) return;
						await returnFn(
							router.buildLocation(
								readStudioResourceListTargetFn(type, project.projectId),
							),
							true,
						);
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
		router,
		type,
		project,
		resourceUid,
		owner,
		isCurrentFn,
		returnFn,
	]);
	return {
		usages,
		confirming: state.confirming,
		deleting: state.result.waiting,
		error: RendererRuntime.runSync(readSettledAsyncResultErrorFx(state.result)),
		openFn,
		cancelFn,
		confirmFn,
	};
};
