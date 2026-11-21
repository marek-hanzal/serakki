// long-file: 352 lines; one Space publication fixture: the synthetic Space, project and mounted routed form its suite shares.
import type { z } from "zod";
import { IdKeySchema } from "~/game-value/schema/IdKeySchema";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { RegistryContext } from "@effect/atom-react";
import { StudioShell } from "~studio/authoring-shell/ui/StudioShell";
import { StudioHostNavigationProvider } from "~studio/authoring-shell/ui/StudioHostNavigationProvider";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	Outlet,
	RouterProvider,
	useParams,
} from "@tanstack/react-router";
import { readSpaceSectionFn } from "~studio/space-authoring/fn/readSpaceSectionFn";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { expect, vi } from "vitest";

import { SpaceFormRoute } from "~studio/space-authoring/ui/SpaceFormRoute";
import { SpaceForm } from "~studio/space-authoring/ui/SpaceForm";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { StudioProjectReplacementEpochAtom } from "~studio/authoring-session/atom/StudioProjectReplacementEpochAtom";
import { StudioUnsavedChanges } from "~studio/authoring-session/service/StudioUnsavedChanges";
import { StudioProjectProvider } from "~studio/authoring-session/ui/StudioProjectProvider";
import { StudioProjectReplacementBoundary } from "~studio/authoring-session/ui/StudioProjectReplacementBoundary";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { serializeProjectFn } from "~studio/project-authoring/fn/serializeProjectFn";

import type { SpaceSchema } from "~/space/schema/SpaceSchema";
import {
	studioTestConfig,
	studioTestResources,
} from "~test/project-authoring/support/studioTestPayload";

export const space: z.infer<typeof SpaceSchema> = {
	atmosphereUid: 301,
	mask: [],
	uid: 12001,
	title: "Space",
	width: 3,
	height: 2,
	board: [
		{
			itemUid: 101,
			x: 0,
			y: 0,
		},
	],
};
export const projectFn = (
	revision: number,
	spaces = [
		space,
	],
): ProjectPayloadSchema.Type => ({
	projectId: "space-publication",
	title: studioTestConfig.meta.title,
	version: {
		major: 1,
		minor: 0,
	},
	createdAtMs: 1,
	updatedAtMs: revision,
	revision,
	config: prepareGameConfigFn({
		...studioTestConfig,
		meta: {
			...studioTestConfig.meta,
			id: "space-publication",
		},
		spaces,
		start:
			spaces[0] === undefined
				? studioTestConfig.start
				: {
						...studioTestConfig.start,
						currentSpaceUid: spaces[0].uid,
						initialSpaceUids: [
							spaces[0].uid,
						],
					},
		groups: [],
	}),
	resources: studioTestResources,
});

export const mountFormFn = async ({
	children,
	spaceUid = space.uid,
	project = projectFn(1),
}: {
	readonly children?: ReactNode;
	readonly spaceUid?: number;
	readonly project?: ProjectPayloadSchema.Type;
} = {}) => {
	let current = project;
	let changedFn: ((projectId: string) => void) | undefined;
	const replaceConfigFn = vi.fn(
		async ({
			config,
			expectedRevision,
		}: {
			config: GameConfigSchema.Type;
			expectedRevision: number;
		}) => {
			if (expectedRevision !== current.revision)
				return {
					type: "failure",
					error: {
						operation: "replace-config",
						reason: "revision-conflict",
						message: "Changed.",
					},
				};
			const previousRevision = current.revision;
			current = {
				...current,
				revision: previousRevision + 1,
				updatedAtMs: current.updatedAtMs + 1,
				config: prepareGameConfigFn(config),
			};
			return {
				type: "success",
				value: serializeProjectFn({
					projectId: current.projectId,
					title: current.config.meta.title,
					version: current.version,
					createdAtMs: current.createdAtMs,
					updatedAtMs: current.updatedAtMs,
					revision: current.revision,
					config: current.config,
					resources: current.resources,
					previousRevision,
				}),
			};
		},
	);
	const readProjectFn = vi.fn(async () => ({
		type: "success",
		value: serializeProjectFn(current),
	}));
	vi.stubGlobal("serakkiStudio", {
		lifecycle: {
			readSimulationPauseFn: async () => ({
				revision: 0,
				paused: false,
			}),
			onSimulationPauseFn: () => () => undefined,
		},
		studio: {
			readProjectFn,
			replaceConfigFn,
			onProjectChangedFn: (listenerFn: (projectId: string) => void) => {
				changedFn = listenerFn;
				return () => {
					changedFn = undefined;
				};
			},
			awaitIdleFn: async () => ({
				type: "success",
				value: undefined,
			}),
			refreshProjectFn: async () => ({
				type: "success",
				value: serializeProjectFn(current),
			}),
		},
		studioMcp: {
			setProjectContextFn: async () => undefined,
			clearProjectContextFn: async () => undefined,
		},
	});
	vi.stubGlobal("scrollTo", vi.fn());
	const owner = await RendererRuntime.runPromise(StudioUnsavedChanges);
	owner.discardAllFn();
	const projectAtom = StudioProjectAtom(current.projectId);
	const epochAtom = StudioProjectReplacementEpochAtom(current.projectId);
	const releaseProjectFn = RendererAtomRegistry.mount(projectAtom);
	const releaseEpochFn = RendererAtomRegistry.mount(epochAtom);
	RendererAtomRegistry.set(projectAtom, {
		replacement: current,
	});
	RendererAtomRegistry.set(epochAtom, 0);
	const loaded = current;
	const rootRoute = createRootRoute();
	const rootRouteApp = createRoute({
		getParentRoute: () => rootRoute,
		id: "_app",
	});
	const studio = createRoute({
		getParentRoute: () => rootRouteApp,
		path: "/studio/$projectId",
		component: () => (
			<StudioProjectProvider loaded={loaded}>
				<StudioProjectReplacementBoundary>
					<StudioShell>
						<Outlet />
					</StudioShell>
				</StudioProjectReplacementBoundary>
			</StudioProjectProvider>
		),
	});
	const form = createRoute({
		getParentRoute: () => studio,
		path: "spaces/$spaceUid/form",
		params: {
			parse: (params) => ({
				...params,
				spaceUid: IdKeySchema.parse(params.spaceUid),
			}),
			stringify: (params) => ({
				...params,
				spaceUid: String(params.spaceUid),
			}),
		},
		component: SpaceFormRoute,
	});
	const section = createRoute({
		getParentRoute: () => form,
		path: "$sectionId",
	});
	const newSpace = createRoute({
		getParentRoute: () => studio,
		path: "spaces/new",
		component: () => {
			const project = useStudioProject();
			const { sectionId } = useParams({
				strict: false,
			});
			return (
				<SpaceForm
					newUid={12009}
					key={project.projectId}
					section={readSpaceSectionFn(sectionId)}
				/>
			);
		},
	});
	const newSection = createRoute({
		getParentRoute: () => newSpace,
		path: "$sectionId",
	});
	const detail = createRoute({
		getParentRoute: () => studio,
		path: "spaces/$spaceUid/detail/$sectionId",
		params: {
			parse: (params) => ({
				...params,
				spaceUid: IdKeySchema.parse(params.spaceUid),
			}),
			stringify: (params) => ({
				...params,
				spaceUid: String(params.spaceUid),
			}),
		},
		component: () => null,
	});
	const list = createRoute({
		getParentRoute: () => studio,
		path: "spaces",
		component: () => <p>Collection</p>,
	});
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			rootRouteApp.addChildren([
				studio.addChildren([
					form.addChildren([
						section,
					]),
					newSpace.addChildren([
						newSection,
					]),
					detail,
					list,
				]),
			]),
		]),
		history: createMemoryHistory({
			initialEntries: [
				`/studio/${loaded.projectId}/spaces/${spaceUid}/form/general`,
			],
		}),
		defaultPendingMs: 60_000,
	});
	await router.load();
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	await act(async () =>
		root.render(
			<RegistryContext.Provider value={RendererAtomRegistry}>
				<StudioHostNavigationProvider
					value={{
						leaveFn: async () => undefined,
					}}
				>
					<RouterProvider router={router} />
					{children}
				</StudioHostNavigationProvider>
			</RegistryContext.Provider>,
		),
	);
	return {
		host,
		owner,
		router,
		replaceConfigFn,
		projectAtom,
		epochAtom,
		setRepositoryFn: (project: ProjectPayloadSchema.Type) => {
			current = project;
		},
		publishFn: async (project: ProjectPayloadSchema.Type) => {
			current = project;
			await act(async () => {
				if (changedFn === undefined)
					throw new Error("Missing project publication subscription.");
				changedFn(current.projectId);
				await vi.waitFor(() =>
					expect(RendererAtomRegistry.get(projectAtom)?.revision).toBe(current.revision),
				);
			});
		},
		sectionFn: async (sectionId: "general" | "board" | "atmosphere") => {
			const creating = router.state.matches.some((match) => match.routeId === newSpace.id);
			await act(async () =>
				router.navigate({
					href: creating
						? `/studio/${loaded.projectId}/spaces/new/${sectionId}`
						: `/studio/${loaded.projectId}/spaces/${spaceUid}/form/${sectionId}`,
				}),
			);
		},
		cleanupFn: async () => {
			await act(async () => {
				owner.discardAllFn();
				root.unmount();
			});
			releaseEpochFn();
			releaseProjectFn();
			host.remove();
			vi.unstubAllGlobals();
		},
	};
};
