import { RegistryContext } from "@effect/atom-react";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { vi } from "vitest";

import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { EditorUnsavedChanges } from "~/authoring-session/service/EditorUnsavedChanges";
import { EditorHostNavigationProvider } from "~/authoring-shell/ui/EditorHostNavigation";
import { useEditorItemSpotlightController } from "~/authoring-shell/ui/useEditorItemSpotlightController";
import { useEditorNavigationBlocker } from "~/authoring-shell/ui/useEditorNavigationBlocker";
import { useEditorShellCommands } from "~/authoring-shell/ui/useEditorShellCommands";
import { releaseCurrentEditorBoardGameFx } from "~/editor-board/fx/releaseCurrentEditorBoardGameFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { serializeProjectFn } from "~/project-authoring/fn/serializeProjectFn";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import {
	editorTestPayload,
	editorTestResources,
} from "~test/project-authoring/support/editorTestPayload";
import { TranslationTestProvider } from "~test/support/TranslationTestProvider";

export const createFixtureFn = async () => {
	const project = {
		projectId: "spotlight-a",
		title: "Spotlight",
		version: {
			major: 1,
			minor: 0,
		},
		createdAtMs: 1,
		updatedAtMs: 1,
		revision: 1,
		config: prepareGameConfigFn(editorTestPayload.config),
		resources: editorTestResources,
	};
	const releases = [
		"spotlight-a",
		"spotlight-b",
	].map((projectId) => {
		const atom = EditorProjectAtom(projectId);
		const releaseFn = RendererAtomRegistry.mount(atom);
		RendererAtomRegistry.set(atom, {
			replacement: {
				...project,
				projectId,
			},
		});
		return releaseFn;
	});
	const awaitIdleFn = vi.fn(async () => ({
		type: "success" as const,
		value: undefined,
	}));
	const refreshProjectFn = vi.fn(async () => ({
		type: "success" as const,
		value: serializeProjectFn({
			...project,
			revision: 2,
		}),
	}));
	vi.stubGlobal("serakki", {
		lifecycle: {
			readTickTimeFn: async () => performance.now(),
		},
		editor: {
			awaitIdleFn,
			refreshProjectFn,
		},
	});
	const unsaved = RendererRuntime.runSync(EditorUnsavedChanges);
	const admission = RendererRuntime.runSync(ProjectWriteAdmission);
	const leaveFn = vi.fn(async () => undefined);
	let controller: useEditorItemSpotlightController.Output | undefined;
	let commands: useEditorShellCommands.Output | undefined;
	const Probe = () => {
		const { projectId } = editorRoute.useParams();
		const blocker = useEditorNavigationBlocker();
		commands = useEditorShellCommands({
			projectId,
		});
		controller = useEditorItemSpotlightController({
			projectId,
			enabled: !commands.exit.pending && !commands.refresh.pending && !blocker.promptOpen,
			canNavigateFn: commands.canNavigateFn,
		});
		return null;
	};
	const rootRoute = createRootRoute();
	const editorRoute = createRoute({
		getParentRoute: () => rootRoute,
		path: "/desktop/studio/$projectId",
		component: Probe,
	});
	const detailRoute = createRoute({
		getParentRoute: () => editorRoute,
		path: "editor/items/$itemUid/detail/$sectionId",
		component: () => null,
	});
	const outsideRoute = createRoute({
		getParentRoute: () => rootRoute,
		path: "/outside",
		component: () => null,
	});
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			editorRoute.addChildren([
				detailRoute,
			]),
			outsideRoute,
		]),
		history: createMemoryHistory({
			initialEntries: [
				"/desktop/studio/spotlight-a",
			],
		}),
	});
	await router.load();
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	await act(async () =>
		root.render(
			<RegistryContext.Provider value={RendererAtomRegistry}>
				<TranslationTestProvider>
					<EditorHostNavigationProvider
						value={{
							leaveFn,
						}}
					>
						<RouterProvider router={router} />
					</EditorHostNavigationProvider>
				</TranslationTestProvider>
			</RegistryContext.Provider>,
		),
	);
	const draftReleases: Array<() => void> = [];
	return {
		router,
		unsaved,
		admission,
		awaitIdleFn,
		refreshProjectFn,
		leaveFn,
		readControllerFn: () => {
			if (controller === undefined) throw new Error("Missing Spotlight.");
			return controller;
		},
		readCommandsFn: () => {
			if (commands === undefined) throw new Error("Missing shell commands.");
			return commands;
		},
		registerDraftFn: async () => {
			let dirty = true;
			const discardFn = vi.fn(() => {
				dirty = false;
			});
			await act(async () => {
				draftReleases.push(
					unsaved.registerFn("spotlight-draft", {
						discardFn,
						isDirtyFn: () => dirty,
						isValidFn: () => true,
						ownsRouteFn: () => false,
						saveFn: async () => true,
					}),
				);
			});
			return discardFn;
		},
		navigateFn: (href: string) =>
			act(async () => {
				await router.navigate({
					href,
				});
			}),
		closeFn: async () => {
			await act(async () => root.unmount());
			await RendererRuntime.runPromise(releaseCurrentEditorBoardGameFx);
			for (const releaseFn of draftReleases) releaseFn();
			for (const releaseFn of releases) releaseFn();
			host.remove();
			vi.unstubAllGlobals();
		},
	};
};
