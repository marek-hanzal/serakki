import { resolvePath, useRouter, useRouterState } from "@tanstack/react-router";
import { useLayoutEffect, useMemo, type RefObject } from "react";
import { RegistryContext, useAtomSet, useAtomValue } from "@effect/atom-react";
import { use } from "react";
import * as Atom from "effect/reactivity/Atom";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { optimizeStudioVisualFx } from "~/resource-authoring/fx/optimizeStudioVisualFx";
import { readSettledAsyncResultErrorFx } from "~/ui/fx/readSettledAsyncResultErrorFx";

import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { useStudioRetainedSource } from "~/authoring-session/ui/useStudioRetainedSource";
import { useStudioShellNavigation } from "~/authoring-shell/ui/useStudioShellNavigation";
import { useStudioEditShortcut } from "~/authoring-shell/ui/useStudioEditShortcut";
import { StudioArtworkDetailSections } from "~/artwork-authoring/type/StudioArtworkDetailSections";
import { StudioImageDetailSections } from "~/image-authoring/type/StudioImageDetailSections";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import type { ProjectResourceSchema } from "~/project-authoring/schema/ProjectResourceSchema";
import { useSectionShortcuts } from "~/ui/ui/useSectionShortcuts";

export namespace useStudioVisualDetailController {
	export interface Props {
		readonly filter: "all" | "unused" | "with-note";
		readonly query: string;
		readonly resourceUid: string;
		readonly type: "artwork" | "image";
	}

	export interface Output {
		readonly projectId: string;
		readonly resource: ProjectResourceSchema.Type | undefined;
		readonly canEdit: boolean;
		readonly optimizeAvailable: boolean;
		readonly optimizing: boolean;
		readonly optimizeError: unknown;
		readonly optimizeFn: () => void;
		readonly editActionRef: RefObject<HTMLAnchorElement | null>;
		readonly sections: ReadonlyArray<
			StudioArtworkDetailSections.Section | StudioImageDetailSections.Section
		>;
	}
}

/** Owns the routed visual lifetime; a retained Notes shell never grants canonical write admission. */
export const useStudioVisualDetailController = ({
	filter,
	query,
	resourceUid,
	type,
}: useStudioVisualDetailController.Props): useStudioVisualDetailController.Output => {
	const studioEntry = useStudioEntry();

	const project = useStudioProject();
	const registry = use(RegistryContext);
	const router = useRouter();
	const editActionRef = useStudioEditShortcut();
	const canonicalResource = project.resources.find(
		(entry) => entry.uid === resourceUid && entry.type === type,
	);
	const retainedResource = useStudioRetainedSource(
		JSON.stringify([
			project.projectId,
			type,
			resourceUid,
		]),
		canonicalResource,
	);
	const notesActive = useRouterState({
		select: (state) =>
			state.matches.at(-1)?.routeId ===
			(type === "artwork"
				? resolvePath(studioEntry, "./artwork/$resourceUid/detail/notes", "preserve")
				: resolvePath(studioEntry, "./images/$resourceUid/detail/notes", "preserve")),
	});
	// Retain the Notes shell, while its controller blocks writes to a deleted scope.
	const resource = canonicalResource ?? (notesActive ? retainedResource : undefined);
	const sections: ReadonlyArray<
		StudioArtworkDetailSections.Section | StudioImageDetailSections.Section
	> = type === "artwork" ? StudioArtworkDetailSections : StudioImageDetailSections;
	const navigation = useStudioShellNavigation();
	const admitted = canonicalResource !== undefined && navigation.enabled;
	const optimizeAvailable =
		RendererRuntime.runSync(ProjectRepository).optimizeResourceFx !== undefined;
	const optimizeAtom = useMemo(
		() =>
			RendererCommandRuntime.fn(
				(expectedVersion: string) =>
					optimizeStudioVisualFx({
						projectId: project.projectId,
						resourceUid,
						expectedVersion,
					}),
				{
					concurrent: false,
				},
			).pipe(Atom.setIdleTTL(0)),
		[
			project.projectId,
			resourceUid,
			canonicalResource?.version,
		],
	);
	const optimizeResult = useAtomValue(optimizeAtom);
	const runOptimizeFn = useAtomSet(optimizeAtom);
	const owner = useMemo(
		() => ({
			active: false,
		}),
		[
			project,
			type,
			resourceUid,
			filter,
			query,
			admitted,
			router,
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
	const ownsRouteFn = () => {
		if (!owner.active || !admitted || !navigation.canNavigateFn()) return false;
		const routeId = resolvePath(
			studioEntry,
			type === "artwork" ? "./artwork/$resourceUid/detail" : "./images/$resourceUid/detail",
			"preserve",
		);
		// Pending navigation can replace the identity or search before React retires this owner.
		return router
			.matchRoutes(router.state.location)
			.some(
				(match) =>
					match.routeId === routeId &&
					"projectId" in match.params &&
					match.params.projectId === project.projectId &&
					"resourceUid" in match.params &&
					match.params.resourceUid === resourceUid &&
					(match.search.filter ?? "all") === filter &&
					(match.search.query ?? "") === query,
			);
	};
	useSectionShortcuts<StudioArtworkDetailSections.Section | StudioImageDetailSections.Section>({
		enabled: admitted,
		options: sections,
		onSelectFn: (section) => {
			if (!ownsRouteFn()) return;
			void router.navigate({
				from: studioEntry,
				to: section.to,
				params: {
					projectId: project.projectId,
					resourceUid,
				},
				search: {
					filter,
					query,
				},
			});
		},
	});
	return {
		projectId: project.projectId,
		resource,
		canEdit: canonicalResource !== undefined,
		optimizeAvailable,
		optimizing: optimizeResult.waiting,
		optimizeError: RendererRuntime.runSync(readSettledAsyncResultErrorFx(optimizeResult)),
		optimizeFn: () => {
			if (
				!ownsRouteFn() ||
				!optimizeAvailable ||
				canonicalResource === undefined ||
				registry.get(optimizeAtom).waiting
			)
				return;
			runOptimizeFn(canonicalResource.version);
		},
		editActionRef,
		sections,
	};
};
