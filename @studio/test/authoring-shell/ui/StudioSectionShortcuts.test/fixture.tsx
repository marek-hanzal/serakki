// long-file: 360 lines; one real Studio router and runtime harness for the StudioSectionShortcuts tests.
import { IdSchema } from "~/game-value/schema/IdSchema";
import { IdKeySchema } from "~/game-value/schema/IdKeySchema";
import { RegistryContext } from "@effect/atom-react";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	Link,
	Outlet,
	RouterProvider,
	useParams,
	useSearch,
} from "@tanstack/react-router";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { vi } from "vitest";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { StudioUnsavedChanges } from "~studio/authoring-session/service/StudioUnsavedChanges";
import { StudioHostNavigationProvider } from "~studio/authoring-shell/ui/StudioHostNavigationProvider";
import { StudioShell } from "~studio/authoring-shell/ui/StudioShell";
import { useStudioEditShortcut } from "~studio/authoring-shell/ui/useStudioEditShortcut";
import { releaseCurrentStudioBoardGameFx } from "~studio/studio-board/fx/releaseCurrentStudioBoardGameFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { readSectionsFn } from "~studio/item-authoring/fn/readSectionsFn";
import { useItemSectionShortcuts } from "~studio/item-authoring/ui/useItemSectionShortcuts";
import { serializeProjectFn } from "~studio/project-authoring/fn/serializeProjectFn";
import { ProjectWriteAdmission } from "~studio/project-authoring/service/ProjectWriteAdmission";
import { useProjectSectionShortcuts } from "~studio/project-authoring/ui/useProjectSectionShortcuts";
import {
	studioTestPayload,
	studioTestResources,
} from "~test/project-authoring/support/studioTestPayload";
import { StudioEntryProvider } from "~studio/studio-entry/ui/StudioEntryProvider";

const EditActionProbe = ({
	projectId,
	itemUid,
	sectionId,
}: {
	readonly projectId: string;
	readonly itemUid?: IdSchema.Type;
	readonly sectionId: string;
}) => {
	const editRef = useStudioEditShortcut();
	return itemUid === undefined ? (
		<Link
			data-action="edit project"
			ref={editRef}
			to="/studio/$projectId/project/form/$sectionId"
			params={{
				projectId,
				sectionId,
			}}
		>
			Edit
		</Link>
	) : (
		<Link
			data-action="edit item"
			ref={editRef}
			to="/studio/$projectId/items/$itemUid/form/$sectionId"
			params={{
				projectId,
				itemUid,
				sectionId,
			}}
		>
			Edit
		</Link>
	);
};

const ItemProbe = ({ destination }: { readonly destination: "detail" | "form" }) => {
	const { projectId, itemUid, sectionId } = useParams({
		strict: false,
	});
	if (projectId === undefined || itemUid === undefined || sectionId === undefined)
		throw new Error("Missing Item identity.");
	const search = useSearch({
		strict: false,
	});
	useItemSectionShortcuts({
		projectId,
		itemUid,
		destination,
		enabled: true,
		sections: readSectionsFn(destination),
		search:
			destination === "form"
				? {
						defaultTitle: search.defaultTitle,
						create: search.create,
						resourceUid: search.resourceUid,
					}
				: undefined,
	});
	return (
		<>
			{destination === "detail" ? (
				<EditActionProbe
					projectId={projectId}
					itemUid={itemUid}
					sectionId={sectionId}
				/>
			) : null}
			<Outlet />
		</>
	);
};
const ProjectProbe = ({ destination }: { readonly destination: "detail" | "form" }) => {
	const { projectId, sectionId } = useParams({
		strict: false,
	});
	if (projectId === undefined || sectionId === undefined)
		throw new Error("Missing Project identity.");
	useProjectSectionShortcuts({
		projectId,
		destination,
	});
	return (
		<>
			{destination === "detail" ? (
				<EditActionProbe
					projectId={projectId}
					sectionId={sectionId}
				/>
			) : null}
			<Outlet />
		</>
	);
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
		projectId: "section-a",
		title: "Section",
		version: {
			major: 1,
			minor: 0,
		},
		createdAtMs: 1,
		updatedAtMs: 1,
		revision: 1,
		config: prepareGameConfigFn(studioTestPayload.config),
		resources: studioTestResources,
	};
	const releases = [
		"section-a",
		"section-b",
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
		},
	});
	const unsaved = RendererRuntime.runSync(StudioUnsavedChanges);
	const admission = RendererRuntime.runSync(ProjectWriteAdmission);
	const leaveFn = vi.fn(async () => undefined);
	const rootRoute = createRootRoute();
	const rootRouteApp = createRoute({
		getParentRoute: () => rootRoute,
		id: "_app",
	});
	const studioRoute = createRoute({
		getParentRoute: () => rootRouteApp,
		path: "/studio/$projectId",
		component: () => (
			<StudioShell>
				<Outlet />
			</StudioShell>
		),
		validateSearch: (search) => ({
			defaultTitle: typeof search.defaultTitle === "string" ? search.defaultTitle : undefined,
			create: search.create === true ? true : undefined,
			resourceUid: IdSchema.safeParse(search.resourceUid).data,
		}),
	});
	const itemRoute = createRoute({
		getParentRoute: () => studioRoute,
		path: "items/$itemUid",
		params: {
			parse: (params) => ({
				...params,
				itemUid: IdKeySchema.parse(params.itemUid),
			}),
			stringify: (params) => ({
				...params,
				itemUid: String(params.itemUid),
			}),
		},
		component: Outlet,
	});
	const itemDetail = createRoute({
		getParentRoute: () => itemRoute,
		path: "detail",
		component: () => <ItemProbe destination="detail" />,
	});
	const itemForm = createRoute({
		getParentRoute: () => itemRoute,
		path: "form",
		component: () => <ItemProbe destination="form" />,
	});
	const projectRoute = createRoute({
		getParentRoute: () => studioRoute,
		path: "project",
		component: Outlet,
	});
	const projectDetail = createRoute({
		getParentRoute: () => projectRoute,
		path: "detail",
		component: () => <ProjectProbe destination="detail" />,
	});
	const projectForm = createRoute({
		getParentRoute: () => projectRoute,
		path: "form",
		component: () => <ProjectProbe destination="form" />,
	});
	const sectionRoute = (
		parent: typeof itemDetail | typeof itemForm | typeof projectDetail | typeof projectForm,
	) =>
		createRoute({
			getParentRoute: () => parent,
			path: "$sectionId",
			component: () => null,
			loader: ({ params }) =>
				params.sectionId === "artwork" || params.sectionId === "board"
					? sectionLoaderFn?.()
					: undefined,
		});
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			rootRouteApp.addChildren([
				studioRoute.addChildren([
					itemRoute.addChildren([
						itemDetail.addChildren([
							sectionRoute(itemDetail),
						]),
						itemForm.addChildren([
							sectionRoute(itemForm),
						]),
					]),
					projectRoute.addChildren([
						projectDetail.addChildren([
							sectionRoute(projectDetail),
						]),
						projectForm.addChildren([
							sectionRoute(projectForm),
						]),
					]),
					createRoute({
						getParentRoute: () => studioRoute,
						path: "export",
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
					<StudioEntryProvider value="/studio/$projectId">
						<RouterProvider router={router} />
					</StudioEntryProvider>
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
		unsaved,
		admission,
		awaitIdleFn,
		refreshProjectFn,
		leaveFn,
		exitFn: () => buttonFn("StudioExit").click(),
		refreshFn: () => buttonFn("StudioProjectRefresh").click(),
		isPendingFn: () => buttonFn("StudioExit").disabled,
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
