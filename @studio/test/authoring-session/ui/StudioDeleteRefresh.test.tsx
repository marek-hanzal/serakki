// long-file: 328 lines; one parameterized delete-and-Refresh settlement scenario.
import { IdKeySchema } from "~/game-value/schema/IdKeySchema";
import { StudioTestUids } from "~test/project-authoring/support/studioTestPayload";
// @vitest-environment jsdom
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { useTestStudioProjectSearch } from "~test/authoring-session/support/useTestStudioProjectSearch";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { serializeProjectFn } from "~studio/project-authoring/fn/serializeProjectFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";

import { RegistryContext, useAtomValue } from "@effect/atom-react";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	Outlet,
	RouterProvider,
} from "@tanstack/react-router";
import { act } from "react";
import { Effect } from "effect";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { StudioProjectReplacementEpochAtom } from "~studio/authoring-session/atom/StudioProjectReplacementEpochAtom";
import { StudioProjectReplacementBoundary } from "~studio/authoring-session/ui/StudioProjectReplacementBoundary";
import { StudioShell } from "~studio/authoring-shell/ui/StudioShell";
import { StudioHostNavigationProvider } from "~studio/authoring-shell/ui/StudioHostNavigationProvider";
import { StudioArtworkDeleteSection } from "~studio/artwork-authoring/ui/StudioArtworkDeleteSection";
import { StudioArtworkDetail } from "~studio/artwork-authoring/ui/StudioArtworkDetail";
import { StudioArtworkSectionHelp } from "~studio/artwork-authoring/ui/StudioArtworkSectionHelp";
import { DeleteSection } from "~studio/item-authoring/ui/DeleteSection";
import { Detail } from "~studio/item-authoring/ui/Detail";

import {
	studioTestPayload,
	studioTestResources,
} from "~test/project-authoring/support/studioTestPayload";
import { StudioEntryProvider } from "~studio/studio-entry/ui/StudioEntryProvider";
const Uids = {
	unused: 6018,
};

const projectId = "delete-refresh";
const projectAtom = StudioProjectAtom(projectId);
vi.mock("~studio/authoring-session/ui/useStudioProject", () => ({
	useStudioProject: () => useAtomValue(projectAtom),
}));
vi.mock("~studio/authoring-session/ui/useStudioProjectSearch", () => ({
	useStudioProjectSearch: () => useTestStudioProjectSearch(useAtomValue(projectAtom)),
}));
vi.mock("~studio/authoring-form/ui/StudioItemThumbnail", () => ({
	StudioItemThumbnail: () => null,
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it.each([
	"artwork",
	"item",
] as const)("finishes %s deletion and publication before a pending hard Refresh", async (kind) => {
	const project: ProjectPayloadSchema.Type = {
		projectId,
		title: studioTestPayload.config.meta.title,
		version: {
			major: 1,
			minor: 0,
		},
		createdAtMs: 1,
		updatedAtMs: 1,
		revision: 0,
		config: prepareGameConfigFn({
			...studioTestPayload.config,
			spaces: studioTestPayload.config.spaces.map((space) => ({
				...space,
				board: [],
			})),
		}),
		resources: [
			...studioTestResources,
			{
				uid: Uids.unused,
				title: "Unused",
				type: "artwork",
				size: 1,
				version: "1",
			},
		],
	};
	const saved: ProjectPayloadSchema.Type = {
		...project,
		revision: 1,
		updatedAtMs: 2,
		config:
			kind === "item"
				? prepareGameConfigFn({
						...serializeGameConfigFn(project.config),
						items: {},
					})
				: project.config,
		resources: kind === "artwork" ? studioTestResources : project.resources,
	};
	const releaseProjectFn = RendererAtomRegistry.mount(projectAtom);
	const epochAtom = StudioProjectReplacementEpochAtom(projectId);
	const releaseEpochFn = RendererAtomRegistry.mount(epochAtom);
	RendererAtomRegistry.set(projectAtom, {
		replacement: project,
	});
	RendererAtomRegistry.set(epochAtom, 0);
	let finishDeleteFn!: (value: unknown) => void;
	const response = new Promise<unknown>((resolveFn) => {
		finishDeleteFn = resolveFn;
	});
	const deleteFn = vi.fn(() => response);
	let publishedAtRefresh: ProjectPayloadSchema.Type | undefined;
	const refreshProjectFn = vi.fn(async () => {
		publishedAtRefresh = RendererAtomRegistry.get(projectAtom);
		return {
			type: "success",
			value: serializeProjectFn(saved),
		};
	});
	vi.stubGlobal("serakkiStudio", {
		studio: {
			deleteResourceFn: deleteFn,
			deleteItemFn: deleteFn,
			awaitIdleFn: async () => ({
				type: "success",
				value: undefined,
			}),
			refreshProjectFn,
		},
		lifecycle: {
			readSimulationPauseFn: async () => ({
				revision: 0,
				paused: false,
			}),
			onSimulationPauseFn: () => () => undefined,
		},
	});
	vi.stubGlobal("scrollTo", vi.fn());
	await RendererRuntime.runPromise(Effect.void);
	const rootRoute = createRootRoute();
	const rootRouteApp = createRoute({
		getParentRoute: () => rootRoute,
		id: "_app",
	});
	const studio = createRoute({
		getParentRoute: () => rootRouteApp,
		path: "/studio/$projectId",
		component: () => (
			<StudioProjectReplacementBoundary>
				<StudioShell>
					<Outlet />
				</StudioShell>
			</StudioProjectReplacementBoundary>
		),
	});
	const deletionPath =
		kind === "artwork"
			? "artwork/$resourceUid/detail/delete"
			: "items/$itemUid/detail/$sectionId";
	const deletionComponent = () =>
		kind === "artwork" ? (
			<StudioArtworkDetail
				sectionTitle={StudioArtworkSectionHelp.delete.title}
				filter="unused"
				query=""
				resourceUid={Uids.unused}
				help={StudioArtworkSectionHelp.delete}
			>
				<StudioArtworkDeleteSection
					filter="unused"
					query=""
					resourceUid={Uids.unused}
				/>
			</StudioArtworkDetail>
		) : (
			<Detail
				uid={StudioTestUids.water}
				sectionId="delete"
			>
				<DeleteSection item={project.config.itemById.get(StudioTestUids.water)!} />
			</Detail>
		);
	const artworkDeletion = createRoute({
		getParentRoute: () => studio,
		path: "artwork/$resourceUid/detail/delete",
		params: {
			parse: ({ resourceUid }) => ({
				resourceUid: IdKeySchema.parse(resourceUid),
			}),
			stringify: ({ resourceUid }) => ({
				resourceUid: String(resourceUid),
			}),
		},
		component: deletionComponent,
	});
	const itemDeletion = createRoute({
		getParentRoute: () => studio,
		path: "items/$itemUid/detail/$sectionId",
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
		component: deletionComponent,
	});
	const deletion = kind === "artwork" ? artworkDeletion : itemDeletion;
	const list = createRoute({
		getParentRoute: () => studio,
		path: kind === "artwork" ? "artwork" : "items/list",
		component: () => <div>Collection</div>,
	});
	const exportRoute = createRoute({
		getParentRoute: () => studio,
		path: "export",
		component: () => <div>Export</div>,
	});
	const pathname = `/studio/${projectId}/${deletionPath.replace("$resourceUid", String(Uids.unused)).replace("$itemUid", String(StudioTestUids.water)).replace("$sectionId", "delete")}`;
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			rootRouteApp.addChildren([
				studio.addChildren([
					deletion,
					list,
					exportRoute,
				]),
			]),
		]),
		history: createMemoryHistory({
			initialEntries: [
				pathname,
			],
		}),
		defaultPendingMs: 60_000,
	});
	await router.load();
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	const clickFn = async (marker: string) => {
		const button = document.querySelector<HTMLButtonElement>(`[data-ui="${marker}"]`);
		if (button === null) throw new Error(`Missing ${marker}.`);
		await act(async () => button.click());
	};
	try {
		await act(async () =>
			root.render(
				<RegistryContext.Provider value={RendererAtomRegistry}>
					<StudioHostNavigationProvider
						value={{
							leaveFn: async () => {
								throw new Error("Unexpected host exit.");
							},
						}}
					>
						<StudioEntryProvider value="/studio/$projectId">
							<RouterProvider router={router} />
						</StudioEntryProvider>
					</StudioHostNavigationProvider>
				</RegistryContext.Provider>,
			),
		);
		await clickFn(kind === "artwork" ? "StudioArtworkDeleteOpen" : "StudioItemDeleteOpen");
		await clickFn(
			kind === "artwork" ? "StudioArtworkDeleteConfirm" : "StudioItemDeleteConfirm",
		);
		await vi.waitFor(() => expect(deleteFn).toHaveBeenCalledOnce());
		await clickFn("StudioProjectRefresh");
		expect(refreshProjectFn).not.toHaveBeenCalled();
		await act(async () => {
			finishDeleteFn({
				type: "success",
				value:
					kind === "artwork"
						? serializeProjectFn(saved)
						: {
								projectId,
								title: saved.title,
								version: saved.version,
								createdAtMs: 1,
								updatedAtMs: 2,
								previousRevision: 0,
								revision: 1,
								config: serializeGameConfigFn(saved.config),
								resources: saved.resources,
							},
			});
			await vi.waitFor(() => expect(refreshProjectFn).toHaveBeenCalledOnce());
			await vi.waitFor(() => expect(RendererAtomRegistry.get(epochAtom)).toBe(1));
		});
		expect(publishedAtRefresh).toMatchObject(saved);
		expect(RendererAtomRegistry.get(projectAtom)).toEqual(saved);
		expect(router.state.location.pathname).toBe(pathname);
	} finally {
		finishDeleteFn({
			type: "failure",
			error: {
				operation: kind === "artwork" ? "delete-resource" : "delete-item",
				message: "Stopped",
			},
		});
		// Release a blocked terminal navigation too, so a regression cannot retain its write lease.
		await act(async () =>
			router.navigate({
				href: `/studio/${projectId}/export`,
				ignoreBlocker: true,
			}),
		);
		await act(async () => root.unmount());
		releaseEpochFn();
		releaseProjectFn();
		host.remove();
		vi.unstubAllGlobals();
	}
});

beforeAll(() => Effect.runSync(RendererRuntime.installFx(TestRendererLayer)));
afterAll(() => RendererRuntime.dispose());
