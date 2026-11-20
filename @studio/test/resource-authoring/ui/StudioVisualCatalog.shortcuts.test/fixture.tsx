// long-file: 557 lines; one real Studio router and runtime harness for the StudioVisualCatalog shortcuts tests.
import { IdKeySchema } from "~/game-value/schema/IdKeySchema";
import type { StudioProjectTransport } from "~studio/project-authoring/type/StudioProjectTransport";
import type { TestStudioProjectTransport } from "~test/support/type/TestStudioProjectTransport";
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
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { StudioHostNavigationProvider } from "~studio/authoring-shell/ui/StudioHostNavigationProvider";
import { StudioShell } from "~studio/authoring-shell/ui/StudioShell";
import { ProjectResourceUrlProvider } from "~studio/authoring-session/ui/ProjectResourceUrlProvider";
import { StudioMusicManager } from "~studio/music-authoring/ui/StudioMusicManager";
import { StudioSfxManager } from "~studio/sfx-authoring/ui/StudioSfxManager";
import { releaseCurrentStudioBoardGameFx } from "~studio/studio-board/fx/releaseCurrentStudioBoardGameFx";
import { createStudioProjectIdArtworkRouteFn } from "~studio/studio-entry/ui/createStudioProjectIdArtworkRouteFn";
import { createStudioProjectIdImagesRouteFn } from "~studio/studio-entry/ui/createStudioProjectIdImagesRouteFn";
import { createStudioProjectIdArtworkIndexViewFn } from "~studio/studio-entry/ui/createStudioProjectIdArtworkIndexViewFn";
import { createStudioProjectIdImagesIndexViewFn } from "~studio/studio-entry/ui/createStudioProjectIdImagesIndexViewFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { saveProjectConfigFx } from "~studio/project-authoring/fx/saveProjectConfigFx";
import { readProjectDescriptorFn } from "~studio/project-authoring/fn/readProjectDescriptorFn";
import { serializeProjectFn } from "~studio/project-authoring/fn/serializeProjectFn";
import { ProjectWriteAdmission } from "~studio/project-authoring/service/ProjectWriteAdmission";
import type { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";
import { useTestStudioProjectSearch } from "~test/authoring-session/support/useTestStudioProjectSearch";
import {
	studioTestPayload,
	studioTestResources,
} from "~test/project-authoring/support/studioTestPayload";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { StudioEntryProvider } from "~studio/studio-entry/ui/StudioEntryProvider";
const Uids = {
	sampleMusic: 6032,
	sampleSfx: 6037,
	importedResource: 6038,
};

const useFixtureProject = () => {
	const { projectId } = useParams({
		strict: false,
	});
	if (projectId === undefined) throw new Error("Missing project identity.");
	return useAtomValue(StudioProjectAtom(projectId));
};
vi.mock("~studio/authoring-session/ui/useStudioProject", () => ({
	useStudioProject: () => useFixtureProject(),
}));
vi.mock("~studio/authoring-session/ui/useStudioProjectSearch", () => ({
	useStudioProjectSearch: () => useTestStudioProjectSearch(useFixtureProject()),
}));
vi.mock("~studio/authoring-form/ui/StudioItemThumbnail", () => ({
	StudioItemThumbnail: () => null,
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
beforeAll(() => {
	Effect.runSync(RendererRuntime.installFx(TestRendererLayer));
	RendererRuntime.runSync(Effect.void);
});
afterAll(() => RendererRuntime.dispose());

export const createFixtureFn = async ({
	family,
	initialPath = `/studio/visual-a/${family}?query=resource&filter=all`,
	projectLoaderFn,
	filterLoaderFn,
	outsideLoaderFn,
	importGateFn,
	deleteViewFn,
	editViewFn,
	boardViewFn,
	playlistViewFn,
	playlistListLoaderFn,
}: {
	readonly family: "artwork" | "images" | "music" | "sfx";
	readonly initialPath?: string;
	readonly projectLoaderFn?: (projectId: string) => Promise<void> | undefined;
	readonly filterLoaderFn?: (view?: string) => Promise<void> | undefined;
	readonly outsideLoaderFn?: () => Promise<void>;
	readonly importGateFn?: () => Promise<void>;
	readonly deleteViewFn?: () => ReactNode;
	readonly editViewFn?: () => ReactNode;
	readonly boardViewFn?: () => ReactNode;
	readonly playlistViewFn?: () => ReactNode;
	readonly playlistListLoaderFn?: () => Promise<void>;
}) => {
	const project = {
		projectId: "visual-a",
		title: studioTestPayload.config.meta.title,
		version: {
			major: 1,
			minor: 0,
		},
		createdAtMs: 1,
		updatedAtMs: 1,
		revision: 1,
		config: prepareGameConfigFn(studioTestPayload.config),
		resources: [
			...studioTestResources,
			{
				uid: Uids.sampleMusic,
				title: "Sample music",
				type: "music" as const,
				size: 10,
				version: "1",
			},
			{
				uid: Uids.sampleSfx,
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
		const atom = StudioProjectAtom(projectId);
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
			readonly value: TestStudioProjectTransport.Project;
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
								uid: Uids.importedResource,
								title: "Imported",
								type: props.type,
								size: 1,
								version: "2",
							},
						],
					}),
					resourceUids: [
						Uids.importedResource,
					],
				},
			};
		},
	);
	const readProjectFn = vi.fn(async (projectId: string) => {
		const current = RendererAtomRegistry.get(StudioProjectAtom(projectId));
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
		): Promise<StudioProjectTransport.Result<TestStudioProjectTransport.Commit>> => {
			const current = RendererAtomRegistry.get(StudioProjectAtom(request.projectId));
			if (current === undefined) throw new Error("Missing native commit project.");
			return {
				type: "success" as const,
				value: serializeProjectFn({
					...readProjectDescriptorFn(current),
					config: prepareGameConfigFn(request.config),
					resources: current.resources,
					revision: request.expectedRevision + 1,
					previousRevision: request.expectedRevision,
				}),
			};
		},
	);
	vi.stubGlobal("serakkiStudio", {
		file: {
			readPathFn: (file: File) => `/selected/${file.name}`,
		},
		lifecycle: {
			readSimulationPauseFn: async () => ({
				revision: 0,
				paused: false,
			}),
			onSimulationPauseFn: () => () => undefined,
		},
		studio: {
			awaitIdleFn,
			refreshProjectFn,
			importResourcesFn,
			replaceConfigFn,
			readProjectFn,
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
	const rootRouteApp = createRoute({
		getParentRoute: () => rootRoute,
		id: "_app",
	});
	const studio = createRoute({
		getParentRoute: () => rootRouteApp,
		path: "/studio/$projectId",
		component: () => (
			<ProjectResourceUrlProvider>
				<StudioShell>
					<Outlet />
				</StudioShell>
			</ProjectResourceUrlProvider>
		),
		loader: ({ params }) => projectLoaderFn?.(params.projectId),
	});
	const artwork = createRoute({
		getParentRoute: () => studio,
		path: "artwork",
		validateSearch: createStudioProjectIdArtworkRouteFn("/_app/studio/$projectId/artwork")
			.options.validateSearch,
	});
	const images = createRoute({
		getParentRoute: () => studio,
		path: "images",
		validateSearch: createStudioProjectIdImagesRouteFn("/_app/studio/$projectId/images").options
			.validateSearch,
	});
	const artworkIndex = createRoute({
		getParentRoute: () => artwork,
		path: "/",
		...createStudioProjectIdArtworkIndexViewFn("/_app/studio/$projectId/artwork/"),
		loaderDeps: ({ search }) => ({
			filter: search.filter,
		}),
		loader: ({ deps }) => filterLoaderFn?.(deps.filter),
	});
	const imagesIndex = createRoute({
		getParentRoute: () => images,
		path: "/",
		...createStudioProjectIdImagesIndexViewFn("/_app/studio/$projectId/images/"),
		loaderDeps: ({ search }) => ({
			filter: search.filter,
		}),
		loader: ({ deps }) => filterLoaderFn?.(deps.filter),
	});
	const music = createRoute({
		getParentRoute: () => studio,
		path: "music",
	});
	const sfx = createRoute({
		getParentRoute: () => studio,
		path: "sfx",
	});
	const musicIndex = createRoute({
		getParentRoute: () => music,
		path: "/",
		component: StudioMusicManager,
	});
	const sfxIndex = createRoute({
		getParentRoute: () => sfx,
		path: "/",
		component: StudioSfxManager,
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
		params: {
			parse: ({ resourceUid, ...rest }) => ({
				...rest,
				resourceUid: IdKeySchema.parse(resourceUid),
			}),
			stringify: ({ resourceUid, ...rest }) => ({
				...rest,
				resourceUid: String(resourceUid),
			}),
		},
		component: () => deleteViewFn?.(),
	});
	const editing = createRoute({
		getParentRoute: () => (family === "artwork" ? artwork : images),
		path: "$resourceUid/edit",
		params: {
			parse: ({ resourceUid, ...rest }) => ({
				...rest,
				resourceUid: IdKeySchema.parse(resourceUid),
			}),
			stringify: ({ resourceUid, ...rest }) => ({
				...rest,
				resourceUid: String(resourceUid),
			}),
		},
		component: () => editViewFn?.(),
	});
	const playlists = createRoute({
		getParentRoute: () => studio,
		path: "playlists",
	});
	const playlist = createRoute({
		getParentRoute: () => playlists,
		path: "$playlistUid",
		params: {
			parse: ({ playlistUid }) => ({
				playlistUid: IdKeySchema.parse(playlistUid),
			}),
			stringify: ({ playlistUid }) => ({
				playlistUid: String(playlistUid),
			}),
		},
	});
	const playlistDetail = createRoute({
		getParentRoute: () => playlist,
		path: "detail",
		component: () => playlistViewFn?.(),
	});
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			rootRouteApp.addChildren([
				studio.addChildren([
					playlists.addChildren([
						createRoute({
							getParentRoute: () => playlists,
							path: "/",
							loader: () => playlistListLoaderFn?.(),
						}),
						playlist.addChildren([
							playlistDetail,
						]),
					]),
					createRoute({
						getParentRoute: () => studio,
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
				<StudioHostNavigationProvider
					value={{
						leaveFn,
					}}
				>
					<HotkeysProvider>
						<StudioEntryProvider value="/studio/$projectId">
							<RouterProvider router={router} />
						</StudioEntryProvider>
					</HotkeysProvider>
				</StudioHostNavigationProvider>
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
		leaveFn,
		admission: RendererRuntime.runSync(ProjectWriteAdmission),
		exitFn: () => buttonFn("StudioExit").click(),
		refreshFn: () => buttonFn("StudioProjectRefresh").click(),
		isPendingFn: () => buttonFn("StudioExit").disabled,
		filterButtonFn: (filter: "all" | "unused") => {
			const button = host.querySelector<HTMLButtonElement>(
				`[data-ui="${family === "artwork" ? "StudioArtworkFilter" : "StudioImageFilter"}"][data-action="open section ${filter}"]`,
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
			await RendererRuntime.runPromise(releaseCurrentStudioBoardGameFx);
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
