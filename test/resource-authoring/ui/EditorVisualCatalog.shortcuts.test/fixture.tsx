import type { EditorProjectTransport } from "~/project-authoring/type/EditorProjectTransport";
import type { TestEditorProjectTransport } from "~test/support/type/TestEditorProjectTransport";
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
import { act, type ChangeEvent, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, vi } from "vitest";

import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { EditorHostNavigationProvider } from "~/authoring-shell/ui/EditorHostNavigation";
import { EditorShell } from "~/authoring-shell/ui/EditorShell";
import { ProjectResourceUrlProvider } from "~/authoring-session/ui/ResourceUrlSession";
import { EditorMusicManager } from "~/music-authoring/ui/EditorMusicManager";
import { EditorSfxManager } from "~/sfx-authoring/ui/EditorSfxManager";
import { releaseCurrentEditorBoardGameFx } from "~/editor-board/fx/releaseCurrentEditorBoardGameFx";
import { createStudioProjectIdArtworkRouteFn } from "~/editor-entry/ui/createStudioProjectIdArtworkRouteFn";
import { createStudioProjectIdImagesRouteFn } from "~/editor-entry/ui/createStudioProjectIdImagesRouteFn";
import { createStudioProjectIdArtworkIndexViewFn } from "~/editor-entry/ui/createStudioProjectIdArtworkIndexViewFn";
import { createStudioProjectIdImagesIndexViewFn } from "~/editor-entry/ui/createStudioProjectIdImagesIndexViewFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { saveProjectConfigFx } from "~/project-authoring/fx/saveProjectConfigFx";
import { readProjectDescriptorFn } from "~/project-authoring/fn/readProjectDescriptorFn";
import { serializeProjectFn } from "~/project-authoring/fn/serializeProjectFn";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import type { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";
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

export const createFixtureFn = async ({
	family,
	initialPath = `/desktop/studio/visual-a/${family}?query=resource&filter=all`,
	projectLoaderFn,
	filterLoaderFn,
	outsideLoaderFn,
	importGateFn,
	optimizeGateFn,
	deleteViewFn,
	editViewFn,
	boardViewFn,
}: {
	readonly family: "artwork" | "images" | "music" | "sfx";
	readonly initialPath?: string;
	readonly projectLoaderFn?: (projectId: string) => Promise<void> | undefined;
	readonly filterLoaderFn?: (view?: string) => Promise<void> | undefined;
	readonly outsideLoaderFn?: () => Promise<void>;
	readonly importGateFn?: () => Promise<void>;
	readonly optimizeGateFn?: () => Promise<void>;
	readonly deleteViewFn?: () => ReactNode;
	readonly editViewFn?: () => ReactNode;
	readonly boardViewFn?: () => ReactNode;
}) => {
	const project = {
		projectId: "visual-a",
		title: editorTestPayload.config.meta.title,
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
			{
				uid: "sample-music",
				title: "Sample music",
				type: "music" as const,
				size: 10,
				version: "1",
			},
			{
				uid: "sample-sfx",
				title: "Sample SFX",
				type: "sfx" as const,
				size: 10,
				version: "1",
			},
		],
	};
	const releases = [
		"visual-a",
		"visual-b",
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
	const refreshProjectFn = vi.fn(
		async (): Promise<{
			readonly type: "success";
			readonly value: TestEditorProjectTransport.Project;
		}> => ({
			type: "success" as const,
			value: serializeProjectFn({
				...project,
				revision: 2,
			}),
		}),
	);
	const importResourcesFn = vi.fn(
		async (props: {
			readonly projectId: string;
			readonly type: ResourceTypeSchema.Type;
			readonly files: ReadonlyArray<{
				readonly name: string;
				readonly path: string;
			}>;
		}) => {
			await importGateFn?.();
			return {
				type: "success" as const,
				value: {
					project: serializeProjectFn({
						...project,
						projectId: props.projectId,
						revision: 2,
						resources: [
							...project.resources,
							{
								uid: "imported-resource",
								title: "Imported",
								type: props.type,
								size: 1,
								version: "2",
							},
						],
					}),
					resourceUids: [
						"imported-resource",
					],
				},
			};
		},
	);
	const readProjectFn = vi.fn(async (projectId: string) => {
		const current = RendererAtomRegistry.get(EditorProjectAtom(projectId));
		return {
			type: "success" as const,
			value:
				current === undefined
					? null
					: serializeProjectFn({
							...readProjectDescriptorFn(current),
							revision: current.revision,
							config: current.config,
							resources: current.resources,
						}),
		};
	});
	const replaceConfigFn = vi.fn(
		async (
			request: saveProjectConfigFx.Props,
		): Promise<EditorProjectTransport.Result<TestEditorProjectTransport.Commit>> => {
			const current = RendererAtomRegistry.get(EditorProjectAtom(request.projectId));
			if (current === undefined) throw new Error("Missing native commit project.");
			return {
				type: "success" as const,
				value: serializeProjectFn({
					...readProjectDescriptorFn(current),
					config: prepareGameConfigFn(request.config),
					revision: request.expectedRevision + 1,
					previousRevision: request.expectedRevision,
				}),
			};
		},
	);
	const optimizeResourcesFn = vi.fn(async () => {
		await optimizeGateFn?.();
		throw new Error("Optimizer failed.");
	});
	vi.stubGlobal("serakki", {
		file: {
			readPathFn: (file: File) => `/selected/${file.name}`,
		},
		lifecycle: {
			readTickTimeFn: async () => performance.now(),
		},
		editor: {
			awaitIdleFn,
			refreshProjectFn,
			importResourcesFn,
			replaceConfigFn,
			readProjectFn,
			optimizeResourcesFn,
			onOptimizeResourcesProgressFn: () => () => undefined,
			listNotesFn: async () => ({
				type: "success",
				value: [],
			}),
			onProjectChangedFn: () => () => undefined,
		},
	});
	vi.stubGlobal(
		"ResizeObserver",
		class {
			observe() {}
			unobserve() {}
			disconnect() {}
		},
	);
	const leaveFn = vi.fn(async () => undefined);
	const rootRoute = createRootRoute();
	const editor = createRoute({
		getParentRoute: () => rootRoute,
		path: "/desktop/studio/$projectId",
		component: () => (
			<ProjectResourceUrlProvider>
				<EditorShell>
					<Outlet />
				</EditorShell>
			</ProjectResourceUrlProvider>
		),
		loader: ({ params }) => projectLoaderFn?.(params.projectId),
	});
	const artwork = createRoute({
		getParentRoute: () => editor,
		path: "artwork",
		validateSearch: createStudioProjectIdArtworkRouteFn("/desktop/studio/$projectId/artwork")
			.options.validateSearch,
	});
	const images = createRoute({
		getParentRoute: () => editor,
		path: "images",
		validateSearch: createStudioProjectIdImagesRouteFn("/desktop/studio/$projectId/images")
			.options.validateSearch,
	});
	const artworkIndex = createRoute({
		getParentRoute: () => artwork,
		path: "/",
		...createStudioProjectIdArtworkIndexViewFn("/desktop/studio/$projectId/artwork/"),
		loaderDeps: ({ search }) => ({
			filter: search.filter,
		}),
		loader: ({ deps }) => filterLoaderFn?.(deps.filter),
	});
	const imagesIndex = createRoute({
		getParentRoute: () => images,
		path: "/",
		...createStudioProjectIdImagesIndexViewFn("/desktop/studio/$projectId/images/"),
		loaderDeps: ({ search }) => ({
			filter: search.filter,
		}),
		loader: ({ deps }) => filterLoaderFn?.(deps.filter),
	});
	const music = createRoute({
		getParentRoute: () => editor,
		path: "music",
	});
	const sfx = createRoute({
		getParentRoute: () => editor,
		path: "sfx",
	});
	const musicIndex = createRoute({
		getParentRoute: () => music,
		path: "/",
		component: EditorMusicManager,
	});
	const sfxIndex = createRoute({
		getParentRoute: () => sfx,
		path: "/",
		component: EditorSfxManager,
	});
	const deletion = createRoute({
		getParentRoute: () =>
			({
				artwork,
				images,
				music,
				sfx,
			})[family],
		path:
			family === "artwork" || family === "images"
				? "$resourceUid/detail/delete"
				: "$resourceUid/$sectionId",
		component: () => deleteViewFn?.(),
	});
	const editing = createRoute({
		getParentRoute: () => (family === "artwork" ? artwork : images),
		path: "$resourceUid/edit",
		component: () => editViewFn?.(),
	});
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			editor.addChildren([
				createRoute({
					getParentRoute: () => editor,
					path: "board",
					component: () => boardViewFn?.(),
				}),
				music.addChildren([
					musicIndex,
					...(family === "music"
						? [
								deletion,
							]
						: []),
				]),
				sfx.addChildren([
					sfxIndex,
					...(family === "sfx"
						? [
								deletion,
							]
						: []),
				]),
				artwork.addChildren([
					artworkIndex,
					...(family === "artwork" && editViewFn
						? [
								editing,
							]
						: []),
					...(family === "artwork"
						? [
								deletion,
							]
						: []),
				]),
				images.addChildren([
					imagesIndex,
					...(family === "images" && editViewFn
						? [
								editing,
							]
						: []),
					...(family === "images"
						? [
								deletion,
							]
						: []),
				]),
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
		importResourcesFn,
		replaceConfigFn,
		readProjectFn,
		optimizeResourcesFn,
		leaveFn,
		admission: RendererRuntime.runSync(ProjectWriteAdmission),
		exitFn: () => buttonFn("EditorExit").click(),
		refreshFn: () => buttonFn("EditorProjectRefresh").click(),
		isPendingFn: () => buttonFn("EditorExit").disabled,
		filterButtonFn: (filter: "all" | "unused" | "with-note") => {
			const button = host.querySelector<HTMLButtonElement>(
				`[data-ui="${family === "artwork" ? "EditorArtworkFilter" : "EditorImageFilter"}"][data-action="open section ${filter}"]`,
			);
			if (button === null) throw new Error(`Missing ${filter}.`);
			return button;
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
			for (const releaseFn of releases) releaseFn();
			host.remove();
			vi.unstubAllGlobals();
		},
	};
};

export const selectionFn = (
	input: HTMLInputElement,
	files: ReadonlyArray<File> = [
		new File(
			[
				"test",
			],
			"selected.ogg",
			{
				type: "audio/ogg",
			},
		),
	],
) => {
	Object.defineProperty(input, "files", {
		configurable: true,
		value: files,
	});
	const event = new Event("change");
	return {
		bubbles: event.bubbles,
		cancelable: event.cancelable,
		currentTarget: input,
		defaultPrevented: event.defaultPrevented,
		eventPhase: event.eventPhase,
		isTrusted: event.isTrusted,
		nativeEvent: event,
		preventDefault: () => event.preventDefault(),
		isDefaultPrevented: () => event.defaultPrevented,
		stopPropagation: () => event.stopPropagation(),
		isPropagationStopped: () => false,
		persist: () => undefined,
		target: input,
		timeStamp: event.timeStamp,
		type: event.type,
	} satisfies ChangeEvent<HTMLInputElement>;
};
