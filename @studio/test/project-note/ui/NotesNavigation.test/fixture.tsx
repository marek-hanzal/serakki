// long-file: 280 lines; one routed Notes harness: mocked Notes project, real Shell route tree, unsaved-changes owner and draft controls share one mount lifetime.
import { IdKeySchema } from "~/game-value/schema/IdKeySchema";
import { useTestStudioProjectSearch } from "~test/authoring-session/support/useTestStudioProjectSearch";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { RegistryContext, scheduleTask } from "@effect/atom-react";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	Outlet,
	RouterProvider,
} from "@tanstack/react-router";
import { Effect } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, afterEach, expect, vi } from "vitest";

vi.mock("~studio/authoring-session/ui/useStudioProject", async () => {
	const { studioNotesTestProject } = await import(
		"~test/project-note/support/StudioNotesFixture"
	);
	return {
		useStudioProject: () => studioNotesTestProject,
	};
});
vi.mock("~studio/authoring-session/ui/useStudioProjectSearch", async () => {
	const { studioNotesTestProject } = await import(
		"~test/project-note/support/StudioNotesFixture"
	);
	return {
		useStudioProjectSearch: () => useTestStudioProjectSearch(studioNotesTestProject),
	};
});
vi.mock("~studio/project-note/atom/NoteCommandAtoms", async () => {
	const { StudioNotesTestCommandAtoms } = await import(
		"~test/project-note/support/StudioNotesFixture"
	);
	return {
		NoteCommandAtoms: StudioNotesTestCommandAtoms,
	};
});
vi.mock("~studio/authoring-session/ui/useResourceUrl", () => ({
	useResourceUrl: () => undefined,
}));
vi.mock("motion/react", async () => import("~test/project-note/support/motionReactMock"));
// This fixture owns Notes draft blocking; Back's Shell admission is covered by its lifecycle suite.
vi.mock("~studio/authoring-shell/ui/StudioHistoryBackButton", () => ({
	StudioHistoryBackButton: () => null,
}));

import { StudioUnsavedChangesOwnerAtom } from "~studio/authoring-session/atom/StudioUnsavedChangesOwnerAtom";
import { createStudioUnsavedChangesOwnerFx } from "~studio/authoring-session/fx/createStudioUnsavedChangesOwnerFx";

import { StudioShell } from "~studio/authoring-shell/ui/StudioShell";
import { StudioHostNavigationProvider } from "~studio/authoring-shell/ui/StudioHostNavigationProvider";
import { createStudioProjectIdArtworkResourceUidDetailNotesViewFn } from "~studio/studio-entry/ui/createStudioProjectIdArtworkResourceUidDetailNotesViewFn";
import { createStudioProjectIdItemsItemUidDetailSectionIdViewFn } from "~studio/studio-entry/ui/createStudioProjectIdItemsItemUidDetailSectionIdViewFn";
import { StudioProjectIdNotesView as Notes } from "~studio/studio-entry/ui/StudioProjectIdNotesView";
import { studioNotesTestState as state } from "~test/project-note/support/StudioNotesFixture";
import { StudioEntryProvider } from "~studio/studio-entry/ui/StudioEntryProvider";

const ArtworkNotesRoute = createStudioProjectIdArtworkResourceUidDetailNotesViewFn(
	"/_app/studio/$projectId/artwork/$resourceUid/detail/notes",
);
const ItemDetailRoute = createStudioProjectIdItemsItemUidDetailSectionIdViewFn(
	"/_app/studio/$projectId/items/$itemUid/detail/$sectionId",
);

const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
	for (const cleanupFn of cleanups.splice(0).reverse()) await cleanupFn();
	vi.unstubAllGlobals();
});

export const createFixtureFn = async (scope: "global" | "item" | "resource" = "global") => {
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
	state.createFailures = 0;
	state.listFailures = 0;
	state.beforeCreateFn = undefined;
	state.beforeUpdateFn = undefined;
	state.nextNote = 2;
	state.notes = [
		{
			noteId: 20001,
			projectId: "project-one",
			content: "Existing note",
			itemUids: [
				101,
			],
			resourceUids: [
				402,
			],
			createdAtMs: 1,
			updatedAtMs: 1,
		},
	];
	let projectChangedFn: ((projectId: string) => void) | undefined;
	vi.stubGlobal("serakkiStudio", {
		studio: {
			onProjectChangedFn: (listenerFn: (projectId: string) => void) => {
				projectChangedFn = listenerFn;
				return () => {
					projectChangedFn = undefined;
				};
			},
		},
	});
	const registry = AtomRegistry.make({
		scheduleTask,
	});
	const owner = Effect.runSync(createStudioUnsavedChangesOwnerFx());
	registry.set(StudioUnsavedChangesOwnerAtom, owner);
	const Shell = () => {
		return (
			<StudioHostNavigationProvider
				value={{
					leaveFn: async () => undefined,
				}}
			>
				<StudioShell>
					<Outlet />
				</StudioShell>
			</StudioHostNavigationProvider>
		);
	};
	const rootRoute = createRootRoute();
	const rootRouteApp = createRoute({
		getParentRoute: () => rootRoute,
		id: "_app",
	});
	const studio = createRoute({
		getParentRoute: () => rootRouteApp,
		path: "/studio/$projectId",
		component: Shell,
	});
	const notes = createRoute({
		getParentRoute: () => studio,
		path: "notes",
		component: Notes,
	});
	const resourceNotes = createRoute({
		getParentRoute: () => studio,
		path: "artwork/$resourceUid/detail/notes",
		params: {
			parse: (params) => ({
				...params,
				resourceUid: IdKeySchema.parse(params.resourceUid),
			}),
			stringify: (params) => ({
				...params,
				resourceUid: String(params.resourceUid),
			}),
		},
		component: ArtworkNotesRoute.component,
	});
	const itemNotes = createRoute({
		getParentRoute: () => studio,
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
		component: ItemDetailRoute.component,
	});
	const other = createRoute({
		getParentRoute: () => studio,
		path: "items/list",
		component: () => <p>Other workspace</p>,
	});
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			rootRouteApp.addChildren([
				studio.addChildren([
					notes,
					resourceNotes,
					itemNotes,
					other,
				]),
			]),
		]),
		history: createMemoryHistory({
			initialEntries: [
				{
					global: "/studio/project-one/notes",
					item: "/studio/project-one/items/101/detail/notes",
					resource: "/studio/project-one/artwork/402/detail/notes",
				}[scope],
			],
		}),
	});
	await router.load();
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	cleanups.push(async () => {
		await act(async () => owner.decideFn("cancel"));
		await act(async () => root.unmount());
		registry.dispose();
		host.remove();
	});
	await act(async () =>
		root.render(
			<RegistryContext.Provider value={registry}>
				<StudioEntryProvider value="/studio/$projectId">
					<RouterProvider router={router} />
				</StudioEntryProvider>
			</RegistryContext.Provider>,
		),
	);
	await vi.waitFor(() => expect(host.querySelector('[data-ui="StudioNote"]')).not.toBeNull());
	const fieldFn = (mode: "create" | "edit") =>
		host.querySelector<HTMLTextAreaElement>(
			mode === "edit"
				? '[data-ui="StudioNoteEditCard"] textarea'
				: '[data-ui="StudioNotesComposer"] textarea',
		)!;
	const changeFn = async (mode: "create" | "edit", value: string) =>
		act(async () => {
			const field = fieldFn(mode);
			Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(
				field,
				value,
			);
			field.dispatchEvent(
				new Event("input", {
					bubbles: true,
				}),
			);
		});
	const editFn = () =>
		act(async () =>
			host.querySelector<HTMLButtonElement>('[data-ui="StudioNoteEdit"]')!.click(),
		);
	return {
		host,
		owner,
		router,
		fieldFn,
		changeFn,
		editFn,
		refreshFn: () =>
			act(async () => {
				if (projectChangedFn === undefined)
					throw new Error("Notes refresh listener is missing.");
				projectChangedFn("project-one");
			}),
		clickNoteFn: (label: string) =>
			act(async () => {
				const button = Array.from(
					host.querySelectorAll<HTMLButtonElement>(
						'[data-ui="StudioNoteEditCard"] button',
					),
				).find((button) => button.textContent === label);
				if (button === undefined) throw new Error(`Missing Note control: ${label}`);
				button.click();
			}),
	};
};

beforeAll(() => {
	Effect.runSync(RendererRuntime.installFx(TestRendererLayer));
	RendererRuntime.runSync(Effect.void);
});
afterAll(() => RendererRuntime.dispose());

// Routed action admission is covered by the lifecycle suite; this fixture owns draft/settlement behavior.
vi.mock("~studio/authoring-shell/ui/useStudioFormNavigation", () => ({
	useStudioFormNavigation: () => ({
		canActFn: () => true,
	}),
}));
