import { RegistryContext } from "@effect/atom-react";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	Outlet,
	RouterProvider,
	useParams,
} from "@tanstack/react-router";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { vi } from "vitest";

import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { EditorHostNavigationProvider } from "~/authoring-shell/ui/EditorHostNavigation";
import { EditorShell } from "~/authoring-shell/ui/EditorShell";
import { releaseCurrentEditorBoardGameFx } from "~/editor-board/fx/releaseCurrentEditorBoardGameFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { serializeProjectFn } from "~/project-authoring/fn/serializeProjectFn";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import { EditorMcp } from "~/authoring-mcp/ui/EditorMcp";
import type { EditorMcpOverviewSchema } from "~/authoring-mcp/schema/EditorMcpOverviewSchema";
import {
	editorTestPayload,
	editorTestResources,
} from "~test/project-authoring/support/editorTestPayload";
import { TranslationTestProvider } from "~test/support/TranslationTestProvider";

const Surface = () => {
	const { sectionId } = useParams({
		strict: false,
	});
	return <EditorMcp section={sectionId === "ngrok" ? "ngrok" : "server"} />;
};

export const createFixtureFn = async ({
	initialPath,
	sectionLoaderFn,
	outsideLoaderFn,
}: {
	readonly initialPath: string;
	readonly sectionLoaderFn?: () => Promise<void>;
	readonly outsideLoaderFn?: () => Promise<void>;
}) => {
	const project = {
		projectId: "mcp-a",
		title: "MCP",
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
		"mcp-a",
		"mcp-b",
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
	const overview: EditorMcpOverviewSchema.Type = {
		port: 32361,
		remotePassword: "fixture-password",
		local: {
			type: "inactive",
		},
		remote: {
			type: "inactive",
		},
	};
	const commandFn = vi.fn(async () => ({
		overview,
	}));
	const configureFn = vi.fn(async () => overview);
	const unsubscribeFn = vi.fn();
	const readOverviewFn = vi.fn(async () => overview);
	vi.stubGlobal("serakki", {
		lifecycle: {
			readTickTimeFn: async () => performance.now(),
		},
		editor: {
			awaitIdleFn,
			refreshProjectFn,
		},
		editorMcp: {
			readOverviewFn,
			commandFn,
			configureFn,
			setProjectContextFn: async () => undefined,
			clearProjectContextFn: async () => undefined,
			onOverviewChangedFn: () => unsubscribeFn,
		},
	});
	const leaveFn = vi.fn(async () => undefined);
	const rootRoute = createRootRoute();
	const editor = createRoute({
		getParentRoute: () => rootRoute,
		path: "/desktop/studio/$projectId",
		component: () => (
			<EditorShell>
				<Outlet />
			</EditorShell>
		),
	});
	const mcp = createRoute({
		getParentRoute: () => editor,
		path: "mcp/$sectionId",
		component: Surface,
		loader: ({ params }) => (params.sectionId === "ngrok" ? sectionLoaderFn?.() : undefined),
	});

	const router = createRouter({
		routeTree: rootRoute.addChildren([
			editor.addChildren([
				mcp,
				createRoute({
					getParentRoute: () => editor,
					path: "notes",
					component: () => null,
				}),
			]),
			createRoute({
				getParentRoute: () => rootRoute,
				path: "/outside",
				component: () => null,
				loader: outsideLoaderFn,
			}),
		]),
		history: createMemoryHistory({
			initialEntries: [
				initialPath,
			],
		}),
		defaultPendingMs: 60000,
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
	const buttonFn = (dataUi: string) => {
		const button = host.querySelector<HTMLButtonElement>(`[data-ui="${dataUi}"]`);
		if (button === null) throw new Error(`Missing ${dataUi}.`);
		return button;
	};
	return {
		router,
		commandFn,
		configureFn,
		readOverviewFn,
		overview,
		unsubscribeFn,
		host,
		awaitIdleFn,
		refreshProjectFn,
		leaveFn,
		admission: RendererRuntime.runSync(ProjectWriteAdmission),
		exitFn: () => buttonFn("EditorExit").click(),
		refreshFn: () => buttonFn("EditorProjectRefresh").click(),
		isPendingFn: () => buttonFn("EditorExit").disabled,
		navigateFn: (href: string) =>
			act(async () => {
				await router.navigate({
					href,
				});
			}),
		closeFn: async () => {
			await act(async () => root.unmount());
			await RendererRuntime.runPromise(releaseCurrentEditorBoardGameFx);
			for (const releaseFn of releases) releaseFn();
			host.remove();
			vi.unstubAllGlobals();
		},
	};
};
