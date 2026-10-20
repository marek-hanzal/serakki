import { StudioEntryProvider } from "~/editor-entry/ui/StudioEntryProvider";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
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
import { EditorUnsavedChanges } from "~/authoring-session/service/EditorUnsavedChanges";
import { useEditorNavigationBlocker } from "~/authoring-shell/ui/useEditorNavigationBlocker";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { useFormController } from "~/item-authoring/ui/useFormController";
import { TranslationContext } from "~/translation/ui/TranslationContext";
import {
	editorTestConfig,
	editorTestResources,
} from "~test/project-authoring/support/editorTestPayload";

// @vitest-environment jsdom

const state = vi.hoisted(
	(): {
		project: ProjectPayloadSchema.Type | undefined;
	} => ({
		project: undefined,
	}),
);
vi.mock("~/authoring-session/ui/useEditorProject", () => ({
	useEditorProject: () => {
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
	itemUid: string,
	studioEntry:
		| "/desktop/studio/$projectId"
		| "/my/studio/$projectId" = "/desktop/studio/$projectId",
) => {
	const original = editorTestConfig.items.water;
	if (original === undefined) throw new Error("Missing synthetic Water item.");
	const item = {
		...original,
		uid: itemUid,
	};
	const project: ProjectPayloadSchema.Type = {
		projectId: "navigation-project",
		title: editorTestConfig.meta.title,
		version: {
			major: 1,
			minor: 0,
		},
		createdAtMs: 1,
		updatedAtMs: 1,
		revision: 0,
		config: prepareGameConfigFn({
			...editorTestConfig,
			items: {
				...editorTestConfig.items,
				[itemUid]: item,
			},
		}),
		resources: editorTestResources,
	};
	state.project = project;
	const owner = RendererRuntime.runSync(EditorUnsavedChanges);
	let controller: useFormController.Output | undefined;
	const Shell = () => {
		const { promptOpen } = useEditorNavigationBlocker();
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
	const studioRoute = createRoute({
		getParentRoute: () => rootRoute,
		path: studioEntry,
		component: Outlet,
	});
	const formRoute = createRoute({
		getParentRoute: () => studioRoute,
		path: "editor/items/$itemUid/form",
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
		path: "editor/items/$itemUid/detail/$sectionId",
		component: () => null,
	});
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			studioRoute.addChildren([
				formRoute.addChildren([
					sectionRoute,
				]),
				detailRoute,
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
				<TranslationContext
					value={{
						textFn: (key) => key,
					}}
				>
					<RouterProvider router={router} />
				</TranslationContext>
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
	it("retains the cloud Studio draft while navigating to another section in the selected branch", async () => {
		const fixture = await createFixture("item:water", "/my/studio/$projectId");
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
			"/my/studio/$projectId/editor/items/$itemUid/form/$sectionId",
		);
		expect(fixture.owner.getSnapshotFn().promptOpen).toBe(false);
		expect(fixture.readControllerFn().form).toBe(initialForm);
		expect(initialForm.state.values.title).toBe("Local unsaved title");
	});

	it.each([
		"water",
		"item:water",
		"item/one",
		"žluťoučká voda",
	])(
		"retains the same dirty draft across sections for %s without asking to leave",
		async (itemUid) => {
			const fixture = await createFixture(itemUid);
			const initialForm = fixture.readControllerFn().form;
			for (const sectionId of [
				"production",
				"artwork",
			]) {
				let navigation: Promise<void> | undefined;
				await act(async () => {
					navigation = fixture.router.navigate({
						to: fixture.sectionRoute.fullPath,
						params: {
							...fixture.params,
							sectionId,
						},
					});
				});
				await vi.waitFor(() => {
					expect(fixture.router.state.matches.at(-1)?.params).toMatchObject({
						itemUid,
						sectionId,
					});
				});
				await navigation;
				expect(fixture.owner.getSnapshotFn().promptOpen).toBe(false);
				expect(fixture.readControllerFn().form).toBe(initialForm);
				expect(initialForm.state.isDirty).toBe(true);
				expect(initialForm.state.values.title).toBe("Local unsaved title");
			}
		},
	);

	it.each([
		"another Item",
		"another project",
		"outside form",
	] as const)(
		"blocks departure to %s and Cancel retains the routed draft",
		async (destination) => {
			const fixture = await createFixture("item:water");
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
						itemUid:
							destination === "another Item"
								? "item:water-other"
								: fixture.params.itemUid,
						projectId:
							destination === "another project"
								? "another-project"
								: fixture.params.projectId,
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
vi.mock("~/authoring-shell/ui/useEditorFormNavigation", () => ({
	useEditorFormNavigation: () => ({
		canActFn: () => true,
	}),
}));

// This lower draft suite leaves UI Shell admission to the routed lifecycle proofs.
vi.mock("~/authoring-shell/ui/useEditorShellNavigation", () => ({
	useEditorShellNavigation: () => ({
		enabled: true,
		canNavigateFn: () => true,
	}),
}));
