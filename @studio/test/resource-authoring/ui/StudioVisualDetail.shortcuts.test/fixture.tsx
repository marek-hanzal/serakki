import { IdKeySchema } from "~/game-value/schema/IdKeySchema";
import { RegistryContext } from "@effect/atom-react";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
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
import { StudioHostNavigationProvider } from "~studio/authoring-shell/ui/StudioHostNavigationProvider";
import { StudioShell } from "~studio/authoring-shell/ui/StudioShell";
import { releaseCurrentStudioBoardGameFx } from "~studio/studio-board/fx/releaseCurrentStudioBoardGameFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { serializeProjectFn } from "~studio/project-authoring/fn/serializeProjectFn";
import { ProjectWriteAdmission } from "~studio/project-authoring/service/ProjectWriteAdmission";
import { StudioVisualDetail } from "~studio/resource-authoring/ui/StudioVisualDetail";
import {
	studioTestPayload,
	studioTestResources,
} from "~test/project-authoring/support/studioTestPayload";
import { StudioEntryProvider } from "~studio/studio-entry/ui/StudioEntryProvider";

export const VisualDetailUids = {
	artworkA: 7201,
	artworkB: 7202,
	imageA: 7203,
	imageB: 7204,
};
const Detail = ({ type }: { readonly type: "artwork" | "image" }) => {
	const { resourceUid } = useParams({
		strict: false,
	});
	const search = useSearch({
		strict: false,
	});
	if (resourceUid === undefined) throw new Error("Missing resource identity.");
	return (
		<StudioVisualDetail
			sectionTitle="Overview"
			type={type}
			resourceUid={resourceUid}
			filter={
				search.filter === "unused" || search.filter === "with-note" ? search.filter : "all"
			}
			query={search.query ?? ""}
			help={{
				title: "Overview",
				content: "Visual shortcut fixture.",
			}}
		>
			<Outlet />
		</StudioVisualDetail>
	);
};

export const createFixtureFn = async ({
	initialPath,
	usageLoaderFn,
	outsideLoaderFn,
}: {
	readonly initialPath: string;
	readonly usageLoaderFn?: () => Promise<void>;
	readonly outsideLoaderFn?: () => Promise<void>;
}) => {
	const project = {
		projectId: "visual-a",
		title: "Visual",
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
				uid: VisualDetailUids.artworkA,
				title: "resource-a",
				type: "artwork" as const,
				size: 1,
				version: "1",
			},
			{
				uid: VisualDetailUids.artworkB,
				title: "resource-b",
				type: "artwork" as const,
				size: 1,
				version: "1",
			},
			{
				uid: VisualDetailUids.imageA,
				title: "resource-a",
				type: "image" as const,
				size: 1,
				version: "1",
			},
			{
				uid: VisualDetailUids.imageB,
				title: "resource-b",
				type: "image" as const,
				size: 1,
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
			<StudioShell>
				<Outlet />
			</StudioShell>
		),
	});
	const visualRoutes = (
		[
			"artwork",
			"images",
		] as const
	).map((segment) => {
		const detail = createRoute({
			getParentRoute: () => studio,
			path: `${segment}/$resourceUid/detail`,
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
			component: () => <Detail type={segment === "artwork" ? "artwork" : "image"} />,
			validateSearch: (search) => ({
				filter:
					search.filter === "unused" || search.filter === "with-note"
						? search.filter
						: "all",
				query: typeof search.query === "string" ? search.query : "",
			}),
		});
		return detail.addChildren(
			[
				"overview",
				"usage",
				"notes",
				"delete",
			].map((path) =>
				createRoute({
					getParentRoute: () => detail,
					path,
					component: () =>
						path === "notes" ? <textarea defaultValue="Notes draft" /> : null,
					loader: () => (path === "usage" ? usageLoaderFn?.() : undefined),
				}),
			),
		);
	});
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			rootRouteApp.addChildren([
				studio.addChildren(visualRoutes),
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
		host,
		router,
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
		removeResourceFn: (uid: number) =>
			act(async () => {
				RendererAtomRegistry.set(StudioProjectAtom(project.projectId), {
					replacement: {
						...project,
						resources: project.resources.filter((entry) => entry.uid !== uid),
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
