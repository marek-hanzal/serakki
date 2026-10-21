import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { RegistryContext } from "@effect/atom-react";
import { StudioShell } from "~/authoring-shell/ui/StudioShell";
import { StudioHostNavigationProvider } from "~/authoring-shell/ui/StudioHostNavigationProvider";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	Outlet,
	RouterProvider,
} from "@tanstack/react-router";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { expect, vi } from "vitest";

import { createStudioProjectIdTemplatesTemplateUidFormViewFn } from "~/studio-entry/ui/createStudioProjectIdTemplatesTemplateUidFormViewFn";
import { StudioProjectIdTemplatesNewView } from "~/studio-entry/ui/StudioProjectIdTemplatesNewView";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { StudioProjectAtom } from "~/authoring-session/atom/StudioProjectAtom";
import { StudioProjectReplacementEpochAtom } from "~/authoring-session/atom/StudioProjectReplacementEpochAtom";
import { StudioUnsavedChanges } from "~/authoring-session/service/StudioUnsavedChanges";
import { StudioProjectProvider } from "~/authoring-session/ui/StudioProjectProvider";
import { StudioProjectReplacementBoundary } from "~/authoring-session/ui/StudioProjectReplacementBoundary";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { serializeProjectFn } from "~/project-authoring/fn/serializeProjectFn";

import type { TemplateSchema } from "~/board-template/schema/TemplateSchema";
import {
	studioTestConfig,
	studioTestResources,
} from "~test/project-authoring/support/studioTestPayload";
import { TranslationTestProvider } from "~test/support/TranslationTestProvider";

export const template: TemplateSchema.Type = {
	uid: "template",
	title: "Template",
	width: 3,
	height: 2,
	board: [
		{
			itemUid: "water",
			x: 0,
			y: 0,
		},
	],
};
export const projectFn = (
	revision: number,
	templates = [
		template,
	],
): ProjectPayloadSchema.Type => ({
	projectId: "template-publication",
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
			id: "template-publication",
		},
		templates,
	}),
	resources: studioTestResources,
});

export const mountFormFn = async ({
	children,
	templateUid = template.uid,
	project = projectFn(1),
}: {
	readonly children?: ReactNode;
	readonly templateUid?: string;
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
					previousRevision,
				}),
			};
		},
	);
	const readProjectFn = vi.fn(async () => ({
		type: "success",
		value: serializeProjectFn(current),
	}));
	vi.stubGlobal("serakki", {
		lifecycle: {
			readTickTimeFn: async () => performance.now(),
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
	const studio = createRoute({
		getParentRoute: () => rootRoute,
		path: "/desktop/studio/$projectId",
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
		path: "templates/$templateUid/form",
		component: createStudioProjectIdTemplatesTemplateUidFormViewFn(
			"/desktop/studio/$projectId/templates/$templateUid/form",
		).component,
	});
	const section = createRoute({
		getParentRoute: () => form,
		path: "$sectionId",
	});
	const newTemplate = createRoute({
		getParentRoute: () => studio,
		path: "templates/new",
		component: StudioProjectIdTemplatesNewView.component,
	});
	const newSection = createRoute({
		getParentRoute: () => newTemplate,
		path: "$sectionId",
	});
	const detail = createRoute({
		getParentRoute: () => studio,
		path: "templates/$templateUid/detail/$sectionId",
		component: () => null,
	});
	const list = createRoute({
		getParentRoute: () => studio,
		path: "templates",
		component: () => <p>Collection</p>,
	});
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			studio.addChildren([
				form.addChildren([
					section,
				]),
				newTemplate.addChildren([
					newSection,
				]),
				detail,
				list,
			]),
		]),
		history: createMemoryHistory({
			initialEntries: [
				`/desktop/studio/${loaded.projectId}/templates/${templateUid}/form/general`,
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
				<TranslationTestProvider>
					<StudioHostNavigationProvider
						value={{
							leaveFn: async () => undefined,
						}}
					>
						<RouterProvider router={router} />
						{children}
					</StudioHostNavigationProvider>
				</TranslationTestProvider>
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
		sectionFn: async (sectionId: "general" | "board") => {
			const creating = router.state.matches.some((match) => match.routeId === newTemplate.id);
			await act(async () =>
				router.navigate({
					href: creating
						? `/desktop/studio/${loaded.projectId}/templates/new/${sectionId}`
						: `/desktop/studio/${loaded.projectId}/templates/${templateUid}/form/${sectionId}`,
				}),
			);
		},
		cleanupFn: async () => {
			owner.discardAllFn();
			await act(async () => root.unmount());
			releaseEpochFn();
			releaseProjectFn();
			host.remove();
			vi.unstubAllGlobals();
		},
	};
};
