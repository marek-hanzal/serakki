import { use, useCallback, useMemo } from "react";
import { RegistryContext, useAtomRef } from "@effect/atom-react";
import { type ParsedLocation, useRouter } from "@tanstack/react-router";
import { Cause, Effect, Exit, Option } from "effect";
import * as AtomRef from "effect/reactivity/AtomRef";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";
import { useStudioReturnNavigation } from "~studio/authoring-shell/ui/useStudioReturnNavigation";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import { useRouteVisit } from "~studio/authoring-shell/ui/useRouteVisit";
import { deleteStudioResourceFx } from "~studio/resource-authoring/fx/deleteStudioResourceFx";
import { readSettledAsyncResultErrorFx } from "~/primitive/fx/readSettledAsyncResultErrorFx";

export namespace useStudioResourceDeleteController {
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
export const useStudioResourceDeleteController = ({
	project,
	resourceUid,
	type,
	canDelete,
	buildReturnTargetFn,
}: useStudioResourceDeleteController.Props): useStudioResourceDeleteController.Output => {
	const registry = use(RegistryContext);
	const router = useRouter();
	const navigation = useStudioShellNavigation();
	const studioEntry = useStudioEntry();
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
			buildReturnTargetFn,
			router,
			navigation.enabled,
			studioEntry,
		],
	);
	const state = useAtomRef(owner.state);
	const visual = type === "artwork" || type === "image";
	const ownsVisitFn = useRouteVisit({
		enabled: navigation.enabled,
		canNavigateFn: navigation.canNavigateFn,
		route: {
			path: `./${type === "image" ? "images" : type}/$resourceUid/${visual ? "detail/delete" : "$sectionId"}`,
			params: visual
				? {
						projectId: project.projectId,
						resourceUid,
					}
				: {
						projectId: project.projectId,
						resourceUid,
						sectionId: "delete",
					},
		},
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
						const target = buildReturnTargetFn();
						await returnFn(target, true);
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
		returnFn,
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
