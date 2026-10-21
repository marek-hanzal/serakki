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
import { TemplateSectionBar } from "~/template-authoring/ui/TemplateSectionBar";
import { TemplateForm } from "~/template-authoring/ui/TemplateForm";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { createStudioProjectIdTemplatesTemplateUidFormRouteFn } from "~/studio-entry/ui/createStudioProjectIdTemplatesTemplateUidFormRouteFn";
import { createStudioProjectIdTemplatesTemplateUidDetailSectionIdRouteFn } from "~/studio-entry/ui/createStudioProjectIdTemplatesTemplateUidDetailSectionIdRouteFn";
import {
	studioTestPayload,
	studioTestResources,
} from "~test/project-authoring/support/studioTestPayload";
import { TranslationTestProvider } from "~test/support/TranslationTestProvider";

const Surface = ({ destination }: { readonly destination: "detail" | "form" | "new" }) => {
	const { templateUid, sectionId } = useParams({
		strict: false,
	});
	const project = useStudioProject();
	const section = sectionId === "board" ? "board" : "general";
	if (destination === "new")
		return (
			<TemplateForm
				key={project.projectId}
				section={section}
			/>
		);
	if (templateUid === undefined) throw new Error("Missing template identity.");
	if (destination === "detail")
		return (
			<TemplateSectionBar
				projectId={project.projectId}
				destination="detail"
				templateUid={templateUid}
				section={sectionId === "delete" ? "delete" : section}
			/>
		);
	const template = project.config.templates?.find((entry) => entry.uid === templateUid);
	if (template === undefined) throw new Error("Missing template.");
	return (
		<TemplateForm
			key={templateUid}
			template={template}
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
		projectId: "template-a",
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
			templates: [
				...(studioTestPayload.config.templates ?? []),
				{
					uid: "new",
					title: "Existing New",
					width: 2,
					height: 2,
					board: [],
				},
				{
					uid: "template.b",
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
		"template-a",
		"template-b",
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
	const detailParams = createStudioProjectIdTemplatesTemplateUidDetailSectionIdRouteFn(
		"/desktop/studio/$projectId/templates/$templateUid/detail/$sectionId",
	).options.params;
	const formParams = createStudioProjectIdTemplatesTemplateUidFormRouteFn(
		"/desktop/studio/$projectId/templates/$templateUid/form",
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
		throw new Error("Missing native Template route params.");
	const detail = createRoute({
		getParentRoute: () => studio,
		path: "templates/$templateUid/detail/$sectionId",
		params: {
			parse: (raw) => parseDetailFn(raw),
			stringify: (params) => stringifyDetailFn(params),
		},
		component: () => (viewFn ? viewFn("detail") : <Surface destination="detail" />),
		loader: ({ params }) => (params.sectionId === "board" ? sectionLoaderFn?.() : undefined),
	});
	const form = createRoute({
		getParentRoute: () => studio,
		path: "templates/$templateUid/form",
		params: {
			parse: (raw) => parseFormFn(raw),
			stringify: (params) => stringifyFormFn(params),
		},
		component: () => (viewFn ? viewFn("form") : <Surface destination="form" />),
	});
	const creation = createRoute({
		getParentRoute: () => studio,
		path: "templates/new",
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
					path: "templates",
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
				<TranslationTestProvider>
					<StudioHostNavigationProvider
						value={{
							leaveFn,
						}}
					>
						<RouterProvider router={router} />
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
