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
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { vi } from "vitest";

import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { StudioUnsavedChanges } from "~/authoring-session/service/StudioUnsavedChanges";
import { StudioProjectAtom } from "~/authoring-session/atom/StudioProjectAtom";
import { StudioHostNavigationProvider } from "~/authoring-shell/ui/StudioHostNavigationProvider";
import { StudioShell } from "~/authoring-shell/ui/StudioShell";
import { releaseCurrentStudioBoardGameFx } from "~/studio-board/fx/releaseCurrentStudioBoardGameFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { serializeProjectFn } from "~/project-authoring/fn/serializeProjectFn";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import { SpaceSectionBar } from "~/space-authoring/ui/SpaceSectionBar";
import { SpaceForm } from "~/space-authoring/ui/SpaceForm";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { createStudioProjectIdSpacesSpaceUidFormRouteFn } from "~/studio-entry/ui/createStudioProjectIdSpacesSpaceUidFormRouteFn";
import { createStudioProjectIdSpacesSpaceUidDetailSectionIdRouteFn } from "~/studio-entry/ui/createStudioProjectIdSpacesSpaceUidDetailSectionIdRouteFn";
import {
	studioTestPayload,
	studioTestResources,
} from "~test/project-authoring/support/studioTestPayload";

const Surface = ({ destination }: { readonly destination: "detail" | "form" | "new" }) => {
	const { spaceUid, sectionId } = useParams({
		strict: false,
	});
	const project = useStudioProject();
	const section = sectionId === "board" ? "board" : "general";
	if (destination === "new")
		return (
			<SpaceForm
				key={project.projectId}
				section={section}
			/>
		);
	if (spaceUid === undefined) throw new Error("Missing space identity.");
	if (destination === "detail")
		return (
			<SpaceSectionBar
				projectId={project.projectId}
				destination="detail"
				spaceUid={spaceUid}
				section={sectionId === "delete" ? "delete" : section}
			/>
		);
	const space = project.config.spaces?.find((entry) => entry.uid === spaceUid);
	if (space === undefined) throw new Error("Missing space.");
	return (
		<SpaceForm
			key={spaceUid}
			space={space}
			section={section}
		/>
	);
};

export const createFixtureFn = async ({
	initialPath,
	sectionLoaderFn,
	outsideLoaderFn,
	viewFn,
	onErrorFn,
}: {
	readonly initialPath: string;
	readonly sectionLoaderFn?: () => Promise<void>;
	readonly outsideLoaderFn?: () => Promise<void>;
	readonly onErrorFn?: (error: unknown) => void;
	readonly viewFn?: (destination: "detail" | "form" | "new" | "list") => ReactNode;
}) => {
	const project = {
		projectId: "space-a",
		title: studioTestPayload.config.meta.title,
		version: {
			major: 1,
			minor: 0,
		},
		createdAtMs: 1,
		updatedAtMs: 1,
		revision: 1,
		config: prepareGameConfigFn({
			...studioTestPayload.config,
			spaces: [
				...(studioTestPayload.config.spaces ?? []),
				{
					ruleSets: [],
					conditions: [],
					lines: [],
					atmosphereUid: "atmosphere:default",
					mask: [],
					uid: "new",
					title: "Existing New",
					width: 2,
					height: 2,
					board: [],
				},
				{
					ruleSets: [],
					conditions: [],
					lines: [],
					atmosphereUid: "atmosphere:default",
					mask: [],
					uid: "space.b",
					title: "Encoded B",
					width: 2,
					height: 2,
					board: [],
				},
			],
		}),
		resources: studioTestResources,
	};
	const releases = [
		"space-a",
		"space-b",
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
	const rootRoute = createRootRoute({
		errorComponent: ({ error }) => {
			onErrorFn?.(error);
			return null;
		},
	});
	const studio = createRoute({
		getParentRoute: () => rootRoute,
		path: "/desktop/studio/$projectId",
		component: () => (
			<StudioShell>
				<Outlet />
			</StudioShell>
		),
	});
	const detailParams = createStudioProjectIdSpacesSpaceUidDetailSectionIdRouteFn(
		"/desktop/studio/$projectId/spaces/$spaceUid/detail/$sectionId",
	).options.params;
	const formParams = createStudioProjectIdSpacesSpaceUidFormRouteFn(
		"/desktop/studio/$projectId/spaces/$spaceUid/form",
	).options.params;
	const parseDetailFn = detailParams?.parse;
	const stringifyDetailFn = detailParams?.stringify;
	const parseFormFn = formParams?.parse;
	const stringifyFormFn = formParams?.stringify;
	if (
		parseDetailFn === undefined ||
		stringifyDetailFn === undefined ||
		parseFormFn === undefined ||
		stringifyFormFn === undefined
	)
		throw new Error("Missing native Space route params.");
	const detail = createRoute({
		getParentRoute: () => studio,
		path: "spaces/$spaceUid/detail/$sectionId",
		params: {
			parse: (raw) => parseDetailFn(raw),
			stringify: (params) => stringifyDetailFn(params),
		},
		component: () => (viewFn ? viewFn("detail") : <Surface destination="detail" />),
		loader: ({ params }) => (params.sectionId === "board" ? sectionLoaderFn?.() : undefined),
	});
	const form = createRoute({
		getParentRoute: () => studio,
		path: "spaces/$spaceUid/form",
		params: {
			parse: (raw) => parseFormFn(raw),
			stringify: (params) => stringifyFormFn(params),
		},
		component: () => (viewFn ? viewFn("form") : <Surface destination="form" />),
	});
	const creation = createRoute({
		getParentRoute: () => studio,
		path: "spaces/new",
		component: () => (viewFn ? viewFn("new") : <Surface destination="new" />),
	});
	const sectionRoute = (parent: typeof form | typeof creation) =>
		createRoute({
			getParentRoute: () => parent,
			path: "$sectionId",
			loader: ({ params }) =>
				params.sectionId === "board" ? sectionLoaderFn?.() : undefined,
		});

	const router = createRouter({
		routeTree: rootRoute.addChildren([
			studio.addChildren([
				detail,
				form.addChildren([
					sectionRoute(form),
				]),
				creation.addChildren([
					sectionRoute(creation),
				]),
				createRoute({
					getParentRoute: () => studio,
					path: "spaces",
					component: () => viewFn?.("list"),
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
				<StudioHostNavigationProvider
					value={{
						leaveFn,
					}}
				>
					<RouterProvider router={router} />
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
		unsaved: RendererRuntime.runSync(StudioUnsavedChanges),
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
		closeFn: async () => {
			RendererRuntime.runSync(StudioUnsavedChanges).discardAllFn();
			await act(async () => root.unmount());
			await RendererRuntime.runPromise(releaseCurrentStudioBoardGameFx);
			for (const releaseFn of releases) releaseFn();
			host.remove();
			vi.unstubAllGlobals();
		},
	};
};
