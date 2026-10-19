import type { ProjectResourceSchema } from "~/project-authoring/schema/ProjectResourceSchema";
import type { EditorResourceOptimization } from "~/resource-authoring/service/EditorResourceOptimization";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { RegistryContext, useAtomSet, useAtomValue } from "@effect/atom-react";
import { resolvePath, useRouter } from "@tanstack/react-router";
import * as Atom from "effect/reactivity/Atom";
import { use, useCallback, useLayoutEffect, useMemo, useState } from "react";

import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { EditorResourceOptimizationAtom } from "~/resource-authoring/atom/EditorResourceOptimizationAtom";
import { useEditorAudioResourceManagerController } from "~/audio-authoring/ui/useEditorAudioResourceManagerController";
import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import type { SfxSchema } from "~/game-config/schema/SfxSchema";
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { useEditorShellNavigation } from "~/authoring-shell/ui/EditorShell";
import { useStudioEntry } from "~/editor-entry/ui/StudioEntry";
import { saveProjectConfigFx } from "~/project-authoring/fx/saveProjectConfigFx";

import type { SfxEventEnumSchema } from "~/sfx-event/schema/SfxEventEnumSchema";
import { readSettledAsyncResultErrorFx } from "~/ui/fx/readSettledAsyncResultErrorFx";

export namespace useEditorSfxManagerController {
	export type View = "all" | "assigned" | "unused";

	export interface Output extends useEditorAudioResourceManagerController.Output {
		readonly resourceUidByEvent: SfxSchema.Type["events"];
		readonly assigningEvent?: SfxEventEnumSchema.Type;
		readonly assigningResourceUid?: string;
		readonly assignmentError?: unknown;
		readonly assignmentPending: boolean;
		readonly mutationDisabled: boolean;
		readonly dropResourceFn: (event: SfxEventEnumSchema.Type) => void;
		readonly onOptimizeFn: () => void;
		readonly optimizationProgress?: EditorResourceOptimization.OptimizeResourcesProgress;
		readonly optimizeError?: unknown;
		readonly optimizePending: boolean;
		readonly setViewFn: (view: View) => void;
		readonly sfx: ReadonlyArray<ProjectResourceSchema.Type>;
		readonly assignResourceFn: (
			event: SfxEventEnumSchema.Type,
			resourceUid: string | undefined,
		) => void;
		readonly revealedResource?: {
			readonly id: string;
		};
		readonly revealResourceFn: (resourceUid: string) => void;
		readonly draggedResourceUid?: string;
		readonly setDraggedResourceUidFn: (resourceUid: string | undefined) => void;
		readonly hoveredEvent?: SfxEventEnumSchema.Type;
		readonly setHoveredEventFn: (event: SfxEventEnumSchema.Type | undefined) => void;
		readonly allSfx: ReadonlyArray<ProjectResourceSchema.Type>;
		readonly view: View;
	}
}

interface ResourceDrag {
	readonly resourceUid: string;
	// Hover belongs to this live drag; retiring it must also retire the target highlight.
	readonly hoveredEvent?: SfxEventEnumSchema.Type;
}

/** Adds one-resource-per-Game-interaction assignment to the shared SFX audio library. */
export const useEditorSfxManagerController = (): useEditorSfxManagerController.Output => {
	const project = useEditorProject();
	const registry = use(RegistryContext);
	const router = useRouter();
	const studioEntry = useStudioEntry();
	const navigation = useEditorShellNavigation();
	// A visit owns command presentation; admitted persistence retains its Effect-owned settlement.
	const assignmentAtom = useMemo(
		() =>
			RendererCommandRuntime.fn(
				(props: saveProjectConfigFx.Props) => saveProjectConfigFx(props),
				{
					concurrent: false,
				},
			).pipe(Atom.setIdleTTL(0)),
		[
			project.projectId,
		],
	);
	const optimizationAtom = EditorResourceOptimizationAtom(project.projectId);
	const isImportBlockedFn = useCallback(
		() =>
			registry.get(optimizationAtom).kind === "optimizing" ||
			registry.get(assignmentAtom).waiting,
		[
			registry,
			optimizationAtom,
			assignmentAtom,
		],
	);
	const audio = useEditorAudioResourceManagerController({
		type: "sfx",
		isImportBlockedFn,
	});
	const assignmentResult = useAtomValue(assignmentAtom);
	const assignSfxFn = useAtomSet(assignmentAtom);
	const optimizationState = useAtomValue(optimizationAtom);
	const optimizeResourcesFn = useAtomSet(optimizationAtom);
	const [assignment, setAssignmentFn] = useState<{
		readonly event: SfxEventEnumSchema.Type;
		readonly resourceUid?: string;
	}>();
	const [view, setViewFn] = useState<useEditorSfxManagerController.View>("all");
	const [revealedResource, setRevealedResourceFn] = useState<{
		readonly id: string;
	}>();
	const allSfx = project.resources.filter(({ type }) => type === "sfx");
	const revealResourceFn = (resourceUid: string) => {
		setViewFn("all");
		audio.setQueryFn("");
		setRevealedResourceFn({
			id: resourceUid,
		});
	};
	const resourceUidByEvent = project.config.sfx?.events ?? {};
	const assignedResourceUids = useMemo(
		() => new Set(Object.values(resourceUidByEvent)),
		[
			resourceUidByEvent,
		],
	);
	const sfx = useMemo(
		() =>
			audio.resources.filter((resource) => {
				const assigned = assignedResourceUids.has(resource.uid);
				return view === "all" || (view === "assigned" ? assigned : !assigned);
			}),
		[
			assignedResourceUids,
			audio.resources,
			view,
		],
	);
	const assignmentPending = assignmentResult.waiting;
	const assignmentError = RendererRuntime.runSync(
		readSettledAsyncResultErrorFx(assignmentResult),
	);
	const optimizePending = optimizationState.kind === "optimizing";
	const optimizeError =
		optimizationState.kind === "failure" && optimizationState.type === "sfx"
			? optimizationState.error
			: undefined;
	const optimizationProgress =
		optimizationState.kind === "optimizing" && optimizationState.type === "sfx"
			? optimizationState.progress
			: undefined;
	const mutationDisabled =
		!navigation.enabled || assignmentPending || optimizePending || audio.importPending;
	const owner = useMemo(
		() => ({
			active: false,
			drag: Atom.make<ResourceDrag | undefined>(undefined),
		}),
		[
			project,
			router,
			studioEntry,
			navigation.enabled,
			assignmentPending,
			optimizePending,
			audio.importPending,
		],
	);
	const drag = useAtomValue(owner.drag);
	useLayoutEffect(() => {
		owner.active = true;
		return () => {
			owner.active = false;
		};
	}, [
		owner,
	]);
	const isCurrentFn = () => {
		if (
			!owner.active ||
			!navigation.enabled ||
			!navigation.canNavigateFn() ||
			registry.get(EditorProjectAtom(project.projectId)) !== project
		)
			return false;
		const routeId = resolvePath(studioEntry, "./sfx/", "preserve");
		return router
			.matchRoutes(router.state.location)
			.some(
				(match) =>
					match.routeId === routeId &&
					"projectId" in match.params &&
					match.params.projectId === project.projectId,
			);
	};
	const canMutateFn = () =>
		isCurrentFn() &&
		!registry.get(assignmentAtom).waiting &&
		registry.get(optimizationAtom).kind !== "optimizing" &&
		!audio.isImportPendingFn();
	const setDraggedResourceUidFn = (resourceUid: string | undefined) => {
		if (!isCurrentFn()) return;
		if (
			resourceUid !== undefined &&
			(!canMutateFn() || !allSfx.some(({ uid }) => uid === resourceUid))
		)
			return;
		registry.set(
			owner.drag,
			resourceUid === undefined
				? undefined
				: {
						resourceUid,
					},
		);
	};
	const setHoveredEventFn = (event: SfxEventEnumSchema.Type | undefined) => {
		if (!isCurrentFn()) return;
		const current = registry.get(owner.drag);
		if (current === undefined || current.hoveredEvent === event) return;
		registry.set(owner.drag, {
			resourceUid: current.resourceUid,
			hoveredEvent: event,
		});
	};
	const assignResourceFn = (event: SfxEventEnumSchema.Type, resourceUid: string | undefined) => {
		if (!canMutateFn()) return;
		if (resourceUid !== undefined && !allSfx.some(({ uid }) => uid === resourceUid)) return;
		if (resourceUidByEvent[event] === resourceUid) return;
		setAssignmentFn({
			event,
			resourceUid,
		});
		const events = {
			...resourceUidByEvent,
		};
		if (resourceUid === undefined) delete events[event];
		else events[event] = resourceUid;
		assignSfxFn({
			config: {
				...serializeGameConfigFn(project.config),
				sfx: {
					events,
				},
			},
			expectedRevision: project.revision,
			projectId: project.projectId,
		});
	};
	const dropResourceFn = (event: SfxEventEnumSchema.Type) => {
		if (!isCurrentFn()) return;
		const current = registry.get(owner.drag);
		// A drop consumes this visit's live drag, never the UID captured by an older render.
		registry.set(owner.drag, undefined);
		if (current !== undefined) assignResourceFn(event, current.resourceUid);
	};
	const onOptimizeFn = () => {
		if (!canMutateFn()) return;
		const resourceUids = project.resources
			.filter(({ type }) => type === "sfx")
			.map(({ uid }) => uid);
		if (resourceUids.length === 0) return;
		optimizeResourcesFn({
			expectedRevision: project.revision,
			kind: "optimize",
			resourceUids,
			type: "sfx",
		});
	};

	return {
		activeResourceUid: audio.activeResourceUid,
		assigningEvent: assignmentPending ? assignment?.event : undefined,
		assigningResourceUid: assignmentPending ? assignment?.resourceUid : undefined,
		assignmentError,
		assignmentPending,
		mutationDisabled,
		dropResourceFn,
		filesInputRef: audio.filesInputRef,
		importDisabled: audio.importDisabled,
		importError: audio.importError,
		importPending: audio.importPending,
		isImportPendingFn: audio.isImportPendingFn,
		onFilesChangeFn: audio.onFilesChangeFn,
		onOptimizeFn,
		openFilesImportFn: audio.openFilesImportFn,
		optimizationProgress,
		optimizeError,
		optimizePending,
		playbackError: audio.playbackError,
		playbackProgress: audio.playbackProgress,
		playing: audio.playing,
		query: audio.query,
		resourceUidByEvent,
		resources: audio.resources,
		seekPlaybackFn: audio.seekPlaybackFn,
		setQueryFn: audio.setQueryFn,
		setVolumeFn: audio.setVolumeFn,
		setViewFn,
		sfx,
		assignResourceFn,
		allSfx,
		revealedResource,
		revealResourceFn,
		draggedResourceUid: drag?.resourceUid,
		setDraggedResourceUidFn,
		hoveredEvent: drag?.hoveredEvent,
		setHoveredEventFn,
		togglePlaybackFn: audio.togglePlaybackFn,
		totalResourceCount: audio.totalResourceCount,
		type: audio.type,
		view,
		volume: audio.volume,
	};
};
