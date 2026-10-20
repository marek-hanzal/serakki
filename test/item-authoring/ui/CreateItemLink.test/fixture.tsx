import { RegistryContext, useAtomValue } from "@effect/atom-react";
import { HotkeysProvider } from "@tanstack/react-hotkeys";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	Outlet,
	RouterProvider,
	useParams,
} from "@tanstack/react-router";
import { Effect } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, vi } from "vitest";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { EditorArtworkDetail } from "~/artwork-authoring/ui/EditorArtworkDetail";
import { EditorArtworkSectionHelp } from "~/artwork-authoring/ui/EditorArtworkSectionHelp";
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { EditorHostNavigationProvider } from "~/authoring-shell/ui/EditorHostNavigationProvider";
import { EditorShell } from "~/authoring-shell/ui/EditorShell";
import { releaseCurrentEditorBoardGameFx } from "~/editor-board/fx/releaseCurrentEditorBoardGameFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { List } from "~/item-authoring/ui/List";
import { serializeProjectFn } from "~/project-authoring/fn/serializeProjectFn";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import { useTestEditorProjectSearch } from "~test/authoring-session/support/useTestEditorProjectSearch";
import {
	editorTestPayload,
	editorTestResources,
} from "~test/project-authoring/support/editorTestPayload";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { TranslationTestProvider } from "~test/support/TranslationTestProvider";

const useFixtureProject = () => {
	const { projectId } = useParams({
		strict: false,
	});
	if (projectId === undefined) throw new Error("Missing project identity.");
	return useAtomValue(EditorProjectAtom(projectId));
};
vi.mock("~/authoring-session/ui/useEditorProject", () => ({
	useEditorProject: () => useFixtureProject(),
}));
vi.mock("~/authoring-session/ui/useEditorProjectSearch", () => ({
	useEditorProjectSearch: () => useTestEditorProjectSearch(useFixtureProject()),
}));
vi.mock("~/authoring-form/ui/EditorItemThumbnail", () => ({
	EditorItemThumbnail: () => null,
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
beforeAll(() => {
	Effect.runSync(RendererRuntime.installFx(TestRendererLayer));
	RendererRuntime.runSync(Effect.void);
});
afterAll(() => RendererRuntime.dispose());

const Artwork = () => {
	const { resourceUid } = useParams({
		strict: false,
	});
	if (resourceUid === undefined) throw new Error("Missing resource identity.");
	return (
		<EditorArtworkDetail
			resourceUid={resourceUid}
			filter="all"
			query=""
			help={EditorArtworkSectionHelp.overview}
		>
			<Outlet />
		</EditorArtworkDetail>
	);
};

export const createFixtureFn = async ({
	initialPath,
	sourceLoaderFn,
	formLoaderFn,
	outsideLoaderFn,
}: {
	readonly initialPath: string;
	readonly sourceLoaderFn?: (
		projectId: string,
		resourceUid?: string,
	) => Promise<void> | undefined;
	readonly formLoaderFn?: () => Promise<void>;
	readonly outsideLoaderFn?: () => Promise<void>;
}) => {
	const project = {
		projectId: "create-a",
		title: "Create",
		version: {
			major: 1,
			minor: 0,
		},
		createdAtMs: 1,
		updatedAtMs: 1,
		revision: 1,
		config: prepareGameConfigFn(editorTestPayload.config),
		resources: [
			...editorTestResources,
			...(
				[
					"art-a",
					"art-b",
				] as const
			).map((uid) => ({
				uid,
				title: uid,
				type: "artwork" as const,
				size: 1,
				version: "1",
			})),
		],
	};
	const releases = [
		"create-a",
		"create-b",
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
			listNotesFn: async () => ({
				type: "success",
				value: [],
			}),
			onProjectChangedFn: () => () => undefined,
		},
	});
	const leaveFn = vi.fn(async () => undefined);
	vi.stubGlobal(
		"ResizeObserver",
		class {
			observe() {}
			unobserve() {}
			disconnect() {}
		},
	);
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
	const artwork = createRoute({
		getParentRoute: () => editor,
		path: "artwork/$resourceUid/detail",
		component: Artwork,
		loader: ({ params }) => sourceLoaderFn?.(params.projectId, params.resourceUid),
	});
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			editor.addChildren([
				createRoute({
					getParentRoute: () => editor,
					path: "editor/items/list",
					component: () => (
						<List
							query=""
							view="name"
							onQueryChangeFn={() => undefined}
							onViewChangeFn={() => undefined}
						/>
					),
					loader: ({ params }) => sourceLoaderFn?.(params.projectId),
				}),
				artwork.addChildren(
					[
						"overview",
						"usage",
					].map((path) =>
						createRoute({
							getParentRoute: () => artwork,
							path,
							component: () => null,
						}),
					),
				),
				createRoute({
					getParentRoute: () => editor,
					path: "editor/items/$itemUid/form/$sectionId",
					component: () => <div>Item form</div>,
					loader: formLoaderFn,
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
						<HotkeysProvider>
							<RouterProvider router={router} />
						</HotkeysProvider>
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
		renameArtworkFn: () =>
			act(async () => {
				RendererAtomRegistry.set(EditorProjectAtom(project.projectId), {
					replacement: {
						...project,
						resources: project.resources.map((resource) =>
							resource.uid === "art-a"
								? {
										...resource,
										title: "Renamed art",
									}
								: resource,
						),
					},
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
