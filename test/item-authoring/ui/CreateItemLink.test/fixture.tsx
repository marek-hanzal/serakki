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
import { StudioArtworkDetail } from "~/artwork-authoring/ui/StudioArtworkDetail";
import { StudioArtworkSectionHelp } from "~/artwork-authoring/ui/StudioArtworkSectionHelp";
import { StudioProjectAtom } from "~/authoring-session/atom/StudioProjectAtom";
import { StudioHostNavigationProvider } from "~/authoring-shell/ui/StudioHostNavigationProvider";
import { StudioShell } from "~/authoring-shell/ui/StudioShell";
import { releaseCurrentStudioBoardGameFx } from "~/studio-board/fx/releaseCurrentStudioBoardGameFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { List } from "~/item-authoring/ui/List";
import { serializeProjectFn } from "~/project-authoring/fn/serializeProjectFn";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import { useTestStudioProjectSearch } from "~test/authoring-session/support/useTestStudioProjectSearch";
import {
	studioTestPayload,
	studioTestResources,
} from "~test/project-authoring/support/studioTestPayload";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { TranslationTestProvider } from "~test/support/TranslationTestProvider";

const useFixtureProject = () => {
	const { projectId } = useParams({
		strict: false,
	});
	if (projectId === undefined) throw new Error("Missing project identity.");
	return useAtomValue(StudioProjectAtom(projectId));
};
vi.mock("~/authoring-session/ui/useStudioProject", () => ({
	useStudioProject: () => useFixtureProject(),
}));
vi.mock("~/authoring-session/ui/useStudioProjectSearch", () => ({
	useStudioProjectSearch: () => useTestStudioProjectSearch(useFixtureProject()),
}));
vi.mock("~/authoring-form/ui/StudioItemThumbnail", () => ({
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
			resourceUid={resourceUid}
			filter="all"
			query=""
			help={StudioArtworkSectionHelp.overview}
		>
			<Outlet />
		</StudioArtworkDetail>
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
		config: prepareGameConfigFn(studioTestPayload.config),
		resources: [
			...studioTestResources,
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
	vi.stubGlobal("serakki", {
		lifecycle: {
			readTickTimeFn: async () => performance.now(),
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
	const studio = createRoute({
		getParentRoute: () => rootRoute,
		path: "/desktop/studio/$projectId",
		component: () => (
			<StudioShell>
				<Outlet />
			</StudioShell>
		),
	});
	const artwork = createRoute({
		getParentRoute: () => studio,
		path: "artwork/$resourceUid/detail",
		component: Artwork,
		loader: ({ params }) => sourceLoaderFn?.(params.projectId, params.resourceUid),
	});
	const router = createRouter({
		routeTree: rootRoute.addChildren([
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
					path: "items/$itemUid/form/$sectionId",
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
					<StudioHostNavigationProvider
						value={{
							leaveFn,
						}}
					>
						<HotkeysProvider>
							<RouterProvider router={router} />
						</HotkeysProvider>
					</StudioHostNavigationProvider>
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
			await RendererRuntime.runPromise(releaseCurrentStudioBoardGameFx);
			for (const releaseFn of releases) releaseFn();
			host.remove();
			vi.unstubAllGlobals();
		},
	};
};
