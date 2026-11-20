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
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { StudioHostNavigationProvider } from "~studio/authoring-shell/ui/StudioHostNavigationProvider";
import { StudioShell } from "~studio/authoring-shell/ui/StudioShell";
import { releaseCurrentStudioBoardGameFx } from "~studio/studio-board/fx/releaseCurrentStudioBoardGameFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { serializeProjectFn } from "~studio/project-authoring/fn/serializeProjectFn";
import { ProjectWriteAdmission } from "~studio/project-authoring/service/ProjectWriteAdmission";
import { StudioAudioResourceDetail } from "~studio/audio-authoring/ui/StudioAudioResourceDetail";
import { StudioAudioResourceRouteParams } from "~studio/audio-authoring/route/StudioAudioResourceRouteParams";
import {
	studioTestPayload,
	studioTestResources,
} from "~test/project-authoring/support/studioTestPayload";
import { StudioEntryProvider } from "~studio/studio-entry/ui/StudioEntryProvider";

export const AudioDetailUids = {
	musicA: 7101,
	musicB: 7102,
	sfxA: 7103,
	sfxB: 7104,
};
const Detail = ({ type }: { readonly type: "music" | "sfx" }) => {
	const { resourceUid, sectionId } = useParams({
		strict: false,
	});
	if (resourceUid === undefined) throw new Error("Missing resource identity.");
	return (
		<StudioAudioResourceDetail
			key={`${resourceUid}:${sectionId}`}
			type={type}
			resourceUid={resourceUid}
			section={sectionId === "edit" || sectionId === "delete" ? sectionId : "view"}
		/>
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
		projectId: "audio-a",
		title: "Audio",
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
				uid: AudioDetailUids.musicA,
				title: "resource-a",
				type: "music" as const,
				size: 1,
				version: "1",
			},
			{
				uid: AudioDetailUids.musicB,
				title: "resource-b",
				type: "music" as const,
				size: 1,
				version: "1",
			},
			{
				uid: AudioDetailUids.sfxA,
				title: "resource-a",
				type: "sfx" as const,
				size: 1,
				version: "1",
			},
			{
				uid: AudioDetailUids.sfxB,
				title: "resource-b",
				type: "sfx" as const,
				size: 1,
				version: "1",
			},
		],
	};
	const releases = [
		"audio-a",
		"audio-b",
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
	const audioRoutes = (
		[
			"music",
			"sfx",
		] as const
	).flatMap((type) => [
		createRoute({
			getParentRoute: () => studio,
			path: `${type}/$resourceUid/$sectionId`,
			params: StudioAudioResourceRouteParams,
			component: () => <Detail type={type} />,
			loader: ({ params }) => (params.sectionId === "view" ? undefined : sectionLoaderFn?.()),
		}),
		createRoute({
			getParentRoute: () => studio,
			path: type,
			component: () => null,
		}),
	]);

	const router = createRouter({
		routeTree: rootRoute.addChildren([
			rootRouteApp.addChildren([
				studio.addChildren(audioRoutes),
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
