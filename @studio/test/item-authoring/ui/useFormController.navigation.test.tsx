import { IdKeySchema } from "~/game-value/schema/IdKeySchema";
import {
	StudioTestUids as U,
	studioTestConfig,
	studioTestResources,
} from "~test/project-authoring/support/studioTestPayload";
import { StudioEntryProvider } from "~studio/studio-entry/ui/StudioEntryProvider";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { Effect } from "effect";
import { RegistryContext } from "@effect/atom-react";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	Outlet,
	RouterProvider,
} from "@tanstack/react-router";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, afterEach, describe, expect, it, vi } from "vitest";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { StudioUnsavedChanges } from "~studio/authoring-session/service/StudioUnsavedChanges";
import { useStudioNavigationBlocker } from "~studio/authoring-shell/ui/useStudioNavigationBlocker";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { useFormController } from "~studio/item-authoring/ui/useFormController";

// @vitest-environment jsdom

const state = vi.hoisted(
	(): {
		project: ProjectPayloadSchema.Type | undefined;
	} => ({
		project: undefined,
	}),
);
vi.mock("~studio/authoring-session/ui/useStudioProject", () => ({
	useStudioProject: () => {
		if (state.project === undefined) throw new Error("Missing navigation test project.");
		return state.project;
	},
}));

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
	for (const cleanupFn of cleanups.splice(0).reverse()) await cleanupFn();
	state.project = undefined;
});

const createFixture = async (
	itemUid: number,
	studioEntry: "/studio/$projectId" | "/studio/$projectId" = "/studio/$projectId",
) => {
	const original = studioTestConfig.items[U.water];
	if (original === undefined) throw new Error("Missing synthetic Water item.");
	const item = {
		...original,
		uid: itemUid,
		conditions: [],
	};
	const project: ProjectPayloadSchema.Type = {
		projectId: "navigation-project",
		title: studioTestConfig.meta.title,
		version: {
			major: 1,
			minor: 0,
		},
		createdAtMs: 1,
		updatedAtMs: 1,
		revision: 0,
		config: prepareGameConfigFn({
			...studioTestConfig,
			items: {
				...studioTestConfig.items,
				[itemUid]: item,
			},
		}),
		resources: studioTestResources,
	};
	state.project = project;
	const owner = RendererRuntime.runSync(StudioUnsavedChanges);
	let controller: useFormController.Output | undefined;
	const Shell = () => {
		const { promptOpen } = useStudioNavigationBlocker();
		return (
			<StudioEntryProvider value={studioEntry}>
				{promptOpen ? (
					<button onClick={() => void owner.decideFn("cancel")}>Cancel</button>
				) : null}
				<Outlet />
			</StudioEntryProvider>
		);
	};
	const rootRoute = createRootRoute({
		component: Shell,
	});
	const rootRouteApp = createRoute({
		getParentRoute: () => rootRoute,
		id: "_app",
	});
	const studioRoute = createRoute({
		getParentRoute: () => rootRouteApp,
		path: studioEntry,
		component: Outlet,
	});
	const formRoute = createRoute({
		getParentRoute: () => studioRoute,
		path: "items/$itemUid/form",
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
		component: () => {
			controller = useFormController({
				initialItem: item,
				isNew: false,
				onInvalidSectionFn: () => undefined,
			});
			return <Outlet />;
		},
	});
	const sectionRoute = createRoute({
		getParentRoute: () => formRoute,
		path: "$sectionId",
		component: () => <span>{sectionRoute.useParams().sectionId}</span>,
	});
	const detailRoute = createRoute({
		getParentRoute: () => studioRoute,
		path: "items/$itemUid/detail/$sectionId",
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
		component: () => null,
	});
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			rootRouteApp.addChildren([
				studioRoute.addChildren([
					formRoute.addChildren([
						sectionRoute,
					]),
					detailRoute,
				]),
			]),
		]),
		history: createMemoryHistory(),
		defaultPendingMs: 60_000,
	});
	const params = {
		projectId: project.projectId,
		itemUid,
		sectionId: "identity",
	};
	await router.navigate({
		to: sectionRoute.fullPath,
		params,
	});
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	cleanups.push(async () => {
		await act(async () => {
			await owner.decideFn("cancel");
			root.unmount();
		});
		host.remove();
	});
	await act(async () => {
		root.render(
			<RegistryContext.Provider value={RendererAtomRegistry}>
				<RouterProvider router={router} />
			</RegistryContext.Provider>,
		);
	});
	const readControllerFn = () => {
		if (controller === undefined) throw new Error("Item form did not mount.");
		return controller;
	};
	await act(async () => readControllerFn().form.setFieldValue("title", "Local unsaved title"));
	expect(owner.getSnapshotFn().hasDirtySession).toBe(true);
	return {
		detailRoute,
		host,
		owner,
		params,
		readControllerFn,
		router,
		sectionRoute,
	};
};

describe("Item form draft route ownership", () => {
	it("retains the Studio draft while navigating to another section in the selected branch", async () => {
		const fixture = await createFixture(6101, "/studio/$projectId");
		const initialForm = fixture.readControllerFn().form;
		await act(async () => {
			await fixture.router.navigate({
				to: fixture.sectionRoute.fullPath,
				params: {
					...fixture.params,
					sectionId: "artwork",
				},
			});
		});
		expect(fixture.router.state.matches.at(-1)?.routeId).toBe(
			"/_app/studio/$projectId/items/$itemUid/form/$sectionId",
		);
		expect(fixture.owner.getSnapshotFn().promptOpen).toBe(false);
		expect(fixture.readControllerFn().form).toBe(initialForm);
		expect(initialForm.state.values.title).toBe("Local unsaved title");
	});

	it.each([
		"another Item",
		"outside form",
	] as const)(
		"blocks departure to %s and Cancel retains the routed draft",
		async (destination) => {
			const fixture = await createFixture(6101);
			const initialLocation = fixture.router.state.location;
			const initialForm = fixture.readControllerFn().form;
			await act(async () => {
				void fixture.router.navigate({
					to:
						destination === "outside form"
							? fixture.detailRoute.fullPath
							: fixture.sectionRoute.fullPath,
					params: {
						...fixture.params,
						itemUid: destination === "another Item" ? 6102 : fixture.params.itemUid,
						projectId: fixture.params.projectId,
					},
				});
			});
			await vi.waitFor(() => expect(fixture.owner.getSnapshotFn().promptOpen).toBe(true));
			expect(fixture.router.state.location).toBe(initialLocation);
			const cancel = fixture.host.querySelector("button");
			if (cancel === null) throw new Error("Missing Cancel action for pending leave.");
			await act(async () => {
				cancel.click();
				await Promise.resolve();
			});
			expect(fixture.owner.getSnapshotFn().promptOpen).toBe(false);
			expect(fixture.router.state.location).toBe(initialLocation);
			expect(fixture.readControllerFn().form).toBe(initialForm);
			expect(initialForm.state.isDirty).toBe(true);
			expect(initialForm.state.values.title).toBe("Local unsaved title");
		},
	);
});

beforeAll(() => Effect.runSync(RendererRuntime.installFx(TestRendererLayer)));
afterAll(() => RendererRuntime.dispose());

// Routed action admission is covered by the lifecycle suite; this fixture owns draft/settlement behavior.
vi.mock("~studio/authoring-shell/ui/useStudioFormNavigation", () => ({
	useStudioFormNavigation: () => ({
		canActFn: () => true,
	}),
}));

// This lower draft suite leaves UI Shell admission to the routed lifecycle proofs.
vi.mock("~studio/authoring-shell/ui/useStudioShellNavigation", () => ({
	useStudioShellNavigation: () => ({
		enabled: true,
		canNavigateFn: () => true,
	}),
}));
