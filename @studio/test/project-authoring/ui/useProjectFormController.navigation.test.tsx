// @vitest-environment jsdom
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { Effect } from "effect";

import { RegistryContext } from "@effect/atom-react";
import {
	type AnyRoute,
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	Outlet,
	redirect,
	RouterProvider,
} from "@tanstack/react-router";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { StudioUnsavedChanges } from "~studio/authoring-session/service/StudioUnsavedChanges";
import { useStudioNavigationBlocker } from "~studio/authoring-shell/ui/useStudioNavigationBlocker";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";

import { createStudioProjectIdProjectFormSectionIdRouteFn } from "~studio/studio-entry/ui/createStudioProjectIdProjectFormSectionIdRouteFn";
import { useProjectFormController } from "~studio/project-authoring/ui/useProjectFormController";
import {
	studioTestConfig,
	studioTestResources,
} from "~test/project-authoring/support/studioTestPayload";
import { StudioEntryProvider } from "~studio/studio-entry/ui/StudioEntryProvider";

const state = vi.hoisted(
	(): {
		project: ProjectPayloadSchema.Type | undefined;
	} => ({
		project: undefined,
	}),
);
vi.mock("~studio/authoring-session/ui/useStudioProject", () => ({
	useStudioProject: () => {
		if (state.project === undefined) throw new Error("Missing project navigation fixture.");
		return state.project;
	},
}));

// The native Form/index redirect is the boundary here; actual Shell races have their own routed suite.
vi.mock("~studio/authoring-shell/ui/useStudioShellNavigation", () => ({
	useStudioShellNavigation: () => ({
		enabled: true,
		canNavigateFn: () => true,
	}),
}));

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("retains an encoded project draft across internal redirects and guards a redirect to Translations", async () => {
	const project: ProjectPayloadSchema.Type = {
		projectId: "project:one/žluťoučký svět",
		title: studioTestConfig.meta.title,
		version: {
			major: 1,
			minor: 0,
		},
		createdAtMs: 1,
		updatedAtMs: 1,
		revision: 1,
		config: prepareGameConfigFn(studioTestConfig),
		resources: studioTestResources,
	};
	state.project = project;
	const owner = RendererRuntime.runSync(StudioUnsavedChanges);
	let controller: useProjectFormController.Output | undefined;
	const rootRoute = createRootRoute({
		component: () => {
			useStudioNavigationBlocker();
			return <Outlet />;
		},
	});
	const rootRouteApp = createRoute({
		getParentRoute: () => rootRoute,
		id: "_app",
	});
	const formRoute = createRoute({
		getParentRoute: () => rootRouteApp,
		path: "/studio/$projectId/project/form",
		component: () => {
			controller = useProjectFormController({
				canActFn: () => true,
				onInvalidDestinationFn: () => undefined,
			});
			return <Outlet />;
		},
	});
	// This isolated root supplies the same params to the native file-route callback.
	const beforeLoadFn: AnyRoute["options"]["beforeLoad"] =
		createStudioProjectIdProjectFormSectionIdRouteFn(
			"/_app/studio/$projectId/project/form/$sectionId",
		).options.beforeLoad;
	const sectionRoute = createRoute({
		getParentRoute: () => formRoute,
		path: "$sectionId",
		beforeLoad: beforeLoadFn,
		component: () => <span>{sectionRoute.useParams().sectionId}</span>,
	});
	const indexRoute = createRoute({
		getParentRoute: () => formRoute,
		path: "/",
		beforeLoad: ({ params }) => {
			throw redirect({
				to: "/studio/$projectId/project/form/$sectionId",
				params: {
					...params,
					sectionId: "general",
				},
				replace: true,
			});
		},
	});
	const detailRoute = createRoute({
		getParentRoute: () => rootRouteApp,
		path: "/studio/$projectId/project/detail/$sectionId",
		component: () => <span>Translations</span>,
	});
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			rootRouteApp.addChildren([
				detailRoute,
				formRoute.addChildren([
					sectionRoute,
					indexRoute,
				]),
			]),
		]),
		history: createMemoryHistory(),
	});
	const params = {
		projectId: project.projectId,
		sectionId: "images",
	};
	await router.navigate({
		to: sectionRoute.fullPath,
		params,
	});
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	const readFormFn = () => {
		if (controller === undefined) throw new Error("Project form did not mount.");
		return controller.form;
	};
	try {
		await act(async () => {
			root.render(
				<RegistryContext.Provider value={RendererAtomRegistry}>
					<StudioEntryProvider value="/studio/$projectId">
						<RouterProvider router={router} />
					</StudioEntryProvider>
				</RegistryContext.Provider>,
			);
		});
		const initialForm = readFormFn();
		await act(async () => initialForm.setFieldValue("title", "Unsaved project title"));
		expect(owner.getSnapshotFn().hasDirtySession).toBe(true);
		await act(async () => {
			void router.navigate({
				to: formRoute.fullPath,
				params: {
					projectId: project.projectId,
				},
			});
		});
		await vi.waitFor(() => {
			expect(router.state.matches.at(-1)?.params).toEqual({
				...params,
				sectionId: "general",
			});
		});
		expect(router.state.matches.at(-1)?.routeId).toBe(sectionRoute.id);
		expect(owner.getSnapshotFn().promptOpen).toBe(false);
		expect(readFormFn()).toBe(initialForm);
		expect(initialForm.state.isDirty).toBe(true);
		expect(initialForm.state.values.title).toBe("Unsaved project title");
		const openTranslationsFn = () =>
			router.navigate({
				to: sectionRoute.fullPath,
				params: {
					...params,
					sectionId: "translations",
				},
			});
		await act(async () => {
			void openTranslationsFn();
		});
		await vi.waitFor(() => expect(owner.getSnapshotFn().promptOpen).toBe(true));
		expect(router.state.matches.at(-1)?.routeId).toBe(sectionRoute.id);
		expect(initialForm.state.values.title).toBe("Unsaved project title");
		await act(async () => {
			await owner.decideFn("cancel");
		});
		expect(router.state.matches.at(-1)?.params).toEqual({
			...params,
			sectionId: "general",
		});
		expect(initialForm.state.isDirty).toBe(true);
		await act(async () => {
			void openTranslationsFn();
		});
		await vi.waitFor(() => expect(owner.getSnapshotFn().promptOpen).toBe(true));
		await act(async () => {
			await owner.decideFn("discard");
		});
		await vi.waitFor(() => expect(router.state.matches.at(-1)?.routeId).toBe(detailRoute.id));
		expect(router.state.matches.at(-1)?.params).toEqual({
			...params,
			sectionId: "translations",
		});
		expect(owner.getSnapshotFn().hasDirtySession).toBe(false);
		expect(project.config.meta.title).toBe(studioTestConfig.meta.title);
	} finally {
		await act(async () => {
			await owner.decideFn("cancel");
			root.unmount();
		});
		host.remove();
		state.project = undefined;
	}
});

beforeAll(() => Effect.runSync(RendererRuntime.installFx(TestRendererLayer)));
afterAll(() => RendererRuntime.dispose());
