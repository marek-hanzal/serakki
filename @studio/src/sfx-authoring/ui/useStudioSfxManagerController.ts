// long-file: 264 lines; one SFX page visit: audio library composition, live drag and hover target and the event assignment command share one visit-currency check.
import type { z } from "zod";
import type { ResourceProjectionSchema } from "~/game-config-resource/schema/ResourceProjectionSchema";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { RegistryContext, useAtomSet, useAtomValue } from "@effect/atom-react";
import { resolvePath, useRouter } from "@tanstack/react-router";
import * as Atom from "effect/reactivity/Atom";
import { use, useCallback, useLayoutEffect, useMemo, useState } from "react";

import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { useStudioAudioResourceManagerController } from "~studio/audio-authoring/ui/useStudioAudioResourceManagerController";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import type { SfxSchema } from "~/game-config/schema/SfxSchema";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import { saveProjectConfigFx } from "~studio/project-authoring/fx/saveProjectConfigFx";

import type { SfxEventEnumSchema } from "~/sfx-event/schema/SfxEventEnumSchema";
import { readSettledAsyncResultErrorFx } from "~/primitive/fx/readSettledAsyncResultErrorFx";

export namespace useStudioSfxManagerController {
	export type View = "all" | "assigned" | "unused";

	export interface Output extends useStudioAudioResourceManagerController.Output {
		readonly resourceUidByEvent: z.infer<typeof SfxSchema>["events"];
		readonly assigningEvent?: SfxEventEnumSchema.Type;
		readonly assignmentError?: unknown;
		readonly assignmentPending: boolean;
		readonly mutationDisabled: boolean;
		readonly dropResourceFn: (event: SfxEventEnumSchema.Type) => void;
		readonly setViewFn: (view: View) => void;
		readonly sfx: ReadonlyArray<z.infer<typeof ResourceProjectionSchema>>;
		readonly assignResourceFn: (
			event: SfxEventEnumSchema.Type,
			resourceUid: number | undefined,
		) => void;
		readonly revealedResource?: {
			readonly id: number;
		};
		readonly revealResourceFn: (resourceUid: number) => void;
		readonly draggedResourceUid?: number;
		readonly setDraggedResourceUidFn: (resourceUid: number | undefined) => void;
		readonly hoveredEvent?: SfxEventEnumSchema.Type;
		readonly setHoveredEventFn: (event: SfxEventEnumSchema.Type | undefined) => void;
		readonly allSfx: ReadonlyArray<z.infer<typeof ResourceProjectionSchema>>;
		readonly view: View;
	}
}

interface ResourceDrag {
	readonly resourceUid: number;
	// Hover belongs to this live drag; retiring it must also retire the target highlight.
	readonly hoveredEvent?: SfxEventEnumSchema.Type;
}

/** Adds one-resource-per-Game-interaction assignment to the shared SFX audio library. */
export const useStudioSfxManagerController = (): useStudioSfxManagerController.Output => {
	const project = useStudioProject();
	const registry = use(RegistryContext);
	const router = useRouter();
	const studioEntry = useStudioEntry();
	const navigation = useStudioShellNavigation();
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
	const isImportBlockedFn = useCallback(
		() => registry.get(assignmentAtom).waiting,
		[
			registry,
			assignmentAtom,
		],
	);
	const audio = useStudioAudioResourceManagerController({
		type: "sfx",
		isImportBlockedFn,
	});
	const assignmentResult = useAtomValue(assignmentAtom);
	const assignSfxFn = useAtomSet(assignmentAtom);
	const [assignmentEvent, setAssignmentEventFn] = useState<SfxEventEnumSchema.Type>();
	const [view, setViewFn] = useState<useStudioSfxManagerController.View>("all");
	const [revealedResource, setRevealedResourceFn] = useState<{
		readonly id: number;
	}>();
	const allSfx = project.resources.filter(({ type }) => type === "sfx");
	const revealResourceFn = (resourceUid: number) => {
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
	const mutationDisabled = !navigation.enabled || assignmentPending || audio.importPending;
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
			registry.get(StudioProjectAtom(project.projectId)) !== project
		)
			return false;
		const fullPath = resolvePath(studioEntry, "./sfx/", "preserve");
		return router
			.matchRoutes(router.state.location)
			.some(
				(match) =>
					match.fullPath === fullPath &&
					"projectId" in match.params &&
					match.params.projectId === project.projectId,
			);
	};
	const canMutateFn = () =>
		isCurrentFn() && !registry.get(assignmentAtom).waiting && !audio.isImportPendingFn();
	const setDraggedResourceUidFn = (resourceUid: number | undefined) => {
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
	const assignResourceFn = (event: SfxEventEnumSchema.Type, resourceUid: number | undefined) => {
		if (!canMutateFn()) return;
		if (resourceUid !== undefined && !allSfx.some(({ uid }) => uid === resourceUid)) return;
		if (resourceUidByEvent[event] === resourceUid) return;
		setAssignmentEventFn(event);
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

	return {
		activeResourceUid: audio.activeResourceUid,
		assigningEvent: assignmentPending ? assignmentEvent : undefined,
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
		openFilesImportFn: audio.openFilesImportFn,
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
