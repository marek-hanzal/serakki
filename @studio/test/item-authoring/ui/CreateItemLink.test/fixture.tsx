import { IdSchema } from "~/game-value/schema/IdSchema";
import { IdKeySchema } from "~/game-value/schema/IdKeySchema";
import { RegistryContext, useAtomValue } from "@effect/atom-react";
import { Route as NewItemRoute } from "~studio/@routes/_app/studio/$projectId/items/new";
import { createStudioUidFx } from "~studio/authoring-session/fx/createStudioUidFx";
import { HotkeysProvider } from "@tanstack/react-hotkeys";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	redirect,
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
import { StudioArtworkDetail } from "~studio/artwork-authoring/ui/StudioArtworkDetail";
import { StudioArtworkSectionHelp } from "~studio/artwork-authoring/ui/StudioArtworkSectionHelp";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { StudioHostNavigationProvider } from "~studio/authoring-shell/ui/StudioHostNavigationProvider";
import { StudioShell } from "~studio/authoring-shell/ui/StudioShell";
import { releaseCurrentStudioBoardGameFx } from "~studio/studio-board/fx/releaseCurrentStudioBoardGameFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { List } from "~studio/item-authoring/ui/List";
import { serializeProjectFn } from "~studio/project-authoring/fn/serializeProjectFn";
import { ProjectWriteAdmission } from "~studio/project-authoring/service/ProjectWriteAdmission";
import { useTestStudioProjectSearch } from "~test/authoring-session/support/useTestStudioProjectSearch";
import {
	studioTestPayload,
	studioTestResources,
} from "~test/project-authoring/support/studioTestPayload";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { StudioEntryProvider } from "~studio/studio-entry/ui/StudioEntryProvider";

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

const Artwork = () => {
	const { resourceUid } = useParams({
		strict: false,
	});
	if (resourceUid === undefined) throw new Error("Missing resource identity.");
	return (
		<StudioArtworkDetail
			sectionTitle="Overview"
			resourceUid={IdSchema.parse(resourceUid)}
			filter="all"
			query=""
			help={StudioArtworkSectionHelp.overview}
		>
			<Outlet />
		</StudioArtworkDetail>
	);
};

export const CreateItemTestUids = {
	artA: 7001,
	artB: 7002,
} as const;

export const createFixtureFn = async ({
	initialPath,
	sourceLoaderFn,
	formLoaderFn,
	outsideLoaderFn,
}: {
	readonly initialPath: string;
	readonly sourceLoaderFn?: (
		projectId: string,
		resourceUid?: number,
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
		config: prepareGameConfigFn(studioTestPayload.config),
		resources: [
			...studioTestResources,
			...(
				[
					{
						uid: CreateItemTestUids.artA,
						title: "art-a",
					},
					{
						uid: CreateItemTestUids.artB,
						title: "art-b",
					},
				] as const
			).map(({ uid, title }) => ({
				uid,
				title,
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
	const refreshProjectFn = vi.fn(async () => ({
		type: "success" as const,
		value: serializeProjectFn({
			...project,
			revision: 2,
		}),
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
	const rootRouteApp = createRoute({
		getParentRoute: () => rootRoute,
		id: "_app",
	});
	const studio = createRoute({
		getParentRoute: () => rootRouteApp,
		path: "/studio/$projectId",
		component: () => (
			<StudioShell>
				<Outlet />
			</StudioShell>
		),
	});
	const artwork = createRoute({
		getParentRoute: () => studio,
		path: "artwork/$resourceUid/detail",
		params: {
			parse: (params) => ({
				...params,
				resourceUid: IdKeySchema.parse(params.resourceUid),
			}),
			stringify: (params) => ({
				...params,
				resourceUid: String(params.resourceUid),
			}),
		},
		component: Artwork,
		loader: ({ params }) =>
			sourceLoaderFn?.(params.projectId, IdSchema.parse(params.resourceUid)),
	});
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			rootRouteApp.addChildren([
				studio.addChildren([
					createRoute({
						getParentRoute: () => studio,
						path: "items/list",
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
						getParentRoute: () => studio,
						path: "items/new",
						validateSearch: NewItemRoute.options.validateSearch,
						// The native callback is tied to its parent tree; this client entry keeps the real issuer and redirect.
						beforeLoad: async ({ params, search, abortController }) => {
							const itemUid = await RendererRuntime.runPromise(
								createStudioUidFx(params.projectId),
								{
									signal: abortController.signal,
								},
							);
							throw redirect({
								to: "/studio/$projectId/items/$itemUid/form/$sectionId",
								params: {
									...params,
									itemUid,
									sectionId: "identity",
								},
								search: {
									...search,
									create: true,
								},
								replace: true,
							});
						},
					}),
					createRoute({
						getParentRoute: () => studio,
						path: "items/$itemUid/form/$sectionId",
						params: {
							parse: ({ itemUid, sectionId }) => ({
								itemUid: IdKeySchema.parse(itemUid),
								sectionId,
							}),
							stringify: ({ itemUid, sectionId }) => ({
								itemUid: String(itemUid),
								sectionId,
							}),
						},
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
		]),
		isServer: false,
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
		leaveFn,
		admission: RendererRuntime.runSync(ProjectWriteAdmission),
		exitFn: () => buttonFn("StudioExit").click(),
		refreshFn: () => buttonFn("StudioProjectRefresh").click(),
		isPendingFn: () => buttonFn("StudioExit").disabled,
		navigateFn: (href: string) =>
			act(async () => {
				await router.navigate({
					href,
				});
			}),
		renameArtworkFn: () =>
			act(async () => {
				RendererAtomRegistry.set(StudioProjectAtom(project.projectId), {
					replacement: {
						...project,
						resources: project.resources.map((resource) =>
							resource.uid === CreateItemTestUids.artA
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
			await RendererRuntime.runPromise(releaseCurrentStudioBoardGameFx);
			for (const releaseFn of releases) releaseFn();
			host.remove();
			vi.unstubAllGlobals();
		},
	};
};
