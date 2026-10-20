// @vitest-environment jsdom
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import type { ProjectCommitPayloadSchema } from "~/project-authoring/schema/ProjectCommitPayloadSchema";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { Effect } from "effect";
import { serializeProjectFn } from "~/project-authoring/fn/serializeProjectFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { RegistryContext, useAtomValue } from "@effect/atom-react";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	RouterProvider,
	Outlet,
	useParams,
} from "@tanstack/react-router";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, afterEach, describe, expect, it, vi } from "vitest";
import { EditorShell } from "~/authoring-shell/ui/EditorShell";
import { EditorHostNavigationProvider } from "~/authoring-shell/ui/EditorHostNavigationProvider";
import { useTestEditorProjectSearch } from "~test/authoring-session/support/useTestEditorProjectSearch";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { Detail } from "~/item-authoring/ui/Detail";
import { DeleteSection } from "~/item-authoring/ui/DeleteSection";
import { NotFound } from "~/item-authoring/ui/NotFound";
import { useItemByUid } from "~/item-authoring/ui/useItemByUid";
import { TranslationContext } from "~/translation/ui/TranslationContext";
import { editorTestPayload } from "~test/project-authoring/support/editorTestPayload";

const projectId = "project-one";
const projectAtom = EditorProjectAtom(projectId);
const itemPath = "/desktop/studio/project-one/editor/items/water/detail/delete";
const listPath = "/desktop/studio/project-one/editor/items/list";

vi.mock("~/authoring-session/ui/useEditorProjectSearch", () => ({
	useEditorProjectSearch: () => useTestEditorProjectSearch(useAtomValue(projectAtom)),
}));
vi.mock("~/authoring-session/ui/useEditorProject", () => ({
	useEditorProject: () => {
		const project = useAtomValue(projectAtom);
		if (project === undefined) throw new Error("Missing test project.");
		return project;
	},
}));

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
	for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
	vi.unstubAllGlobals();
});

const createGate = <Value,>() => {
	let resolve!: (value: Value) => void;
	const promise = new Promise<Value>((resolveFn) => {
		resolve = resolveFn;
	});
	return {
		promise,
		resolve,
	};
};

const createFixture = async ({ force = false, history = true } = {}) => {
	const project: ProjectPayloadSchema.Type = {
		projectId,
		title: editorTestPayload.config.meta.title,
		version: {
			major: 1,
			minor: 0,
		},
		createdAtMs: 1,
		updatedAtMs: 1,
		revision: 0,
		config: prepareGameConfigFn({
			...editorTestPayload.config,
			items: {
				...editorTestPayload.config.items,
				stone: {
					...editorTestPayload.config.items.water!,
					uid: "stone",
				},
			},
			templates: [
				{
					...editorTestPayload.config.templates![0]!,
					board: force ? editorTestPayload.config.templates![0]!.board : [],
				},
			],
		}),
		resources: [],
	};
	const items = new Map(project.config.itemById);
	items.delete("water");
	const commit: ProjectCommitPayloadSchema.Type = {
		projectId,
		title: project.title,
		version: project.version,
		createdAtMs: 1,
		updatedAtMs: 2,
		previousRevision: 0,
		revision: 1,
		config: {
			...project.config,
			itemById: items,
			templates: [
				{
					...project.config.templates![0]!,
					board: [],
				},
			],
		},
	};
	const deletion = createGate<unknown>();
	const navigation = createGate<void>();
	const deleteItemFn = vi.fn(() => deletion.promise);
	vi.stubGlobal("serakki", {
		lifecycle: {
			readTickTimeFn: async () => performance.now(),
		},
		editor: {
			deleteItemFn,
		},
	});
	const unmountProject = RendererAtomRegistry.mount(projectAtom);
	RendererAtomRegistry.set(projectAtom, {
		replacement: project,
	});

	const DetailRoute = () => {
		const { itemUid = "water" } = useParams({
			strict: false,
		});
		const item = useItemByUid(itemUid);
		return (
			<Detail
				uid={itemUid}
				sectionId="delete"
			>
				{item === undefined ? <NotFound uid={itemUid} /> : <DeleteSection item={item} />}
			</Detail>
		);
	};
	const ListRoute = () => {
		const current = useEditorProject();
		return (
			<div data-ui="TestItemList">{Array.from(current.config.itemById.keys()).join(",")}</div>
		);
	};
	const rootRoute = createRootRoute();
	const editorRoute = createRoute({
		getParentRoute: () => rootRoute,
		path: "/desktop/studio/$projectId",
		component: () => (
			<EditorShell>
				<Outlet />
			</EditorShell>
		),
	});
	const listLoader = vi.fn(() => navigation.promise);
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			editorRoute.addChildren([
				createRoute({
					getParentRoute: () => editorRoute,
					path: "board",
					component: () => <div>Board</div>,
				}),
				createRoute({
					getParentRoute: () => editorRoute,
					path: "editor/items/$itemUid/detail/$sectionId",
					component: DetailRoute,
				}),
				createRoute({
					getParentRoute: () => editorRoute,
					path: "editor/items/list",
					loader: listLoader,
					component: ListRoute,
				}),
			]),
		]),
		history: createMemoryHistory({
			initialEntries: history
				? [
						"/desktop/studio/project-one/editor/items/water/detail/identity",
						itemPath,
					]
				: [
						itemPath,
					],
		}),
		defaultPendingMs: 60_000,
	});
	await router.load();
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	const missingFrames: string[] = [];
	const observer = new MutationObserver((records) => {
		for (const record of records) {
			for (const node of record.addedNodes) {
				if (
					node instanceof Element &&
					(node.matches('[data-ui="EditorItemNotFound"]') ||
						node.querySelector('[data-ui="EditorItemNotFound"]') !== null)
				)
					missingFrames.push(node.textContent ?? "");
			}
		}
	});
	observer.observe(container, {
		childList: true,
		subtree: true,
	});
	cleanups.push(async () => {
		deletion.resolve({
			type: "failure",
			error: {
				operation: "delete-item",
				message: "Stopped.",
			},
		});
		navigation.resolve();
		await act(async () => root.unmount());
		observer.disconnect();
		container.remove();
		unmountProject();
	});
	await act(async () => {
		root.render(
			<RegistryContext.Provider value={RendererAtomRegistry}>
				<TranslationContext
					value={{
						textFn: (key) => key,
					}}
				>
					<EditorHostNavigationProvider
						value={{
							leaveFn: async () => undefined,
						}}
					>
						<RouterProvider router={router} />
					</EditorHostNavigationProvider>
				</TranslationContext>
			</RegistryContext.Provider>,
		);
	});
	const click = async (marker: string) => {
		const button = container.querySelector<HTMLButtonElement>(`[data-ui="${marker}"]`);
		if (button === null) throw new Error(`Missing ${marker}.`);
		await act(async () => button.click());
	};
	await click(force ? "EditorItemForceDeleteOpen" : "EditorItemDeleteOpen");
	await click("EditorItemDeleteConfirm");
	return {
		commit,
		container,
		deleteItemFn,
		deletion,
		listLoader,
		missingFrames,
		navigation,
		router,
	};
};

describe("DeleteSection", () => {
	it.each([
		"board",
		"another-item",
	] as const)(
		"publishes an admitted deletion without navigating away from %s",
		async (destination) => {
			const fixture = await createFixture();
			const successorPath =
				destination === "board"
					? "/desktop/studio/project-one/board"
					: "/desktop/studio/project-one/editor/items/stone/detail/delete";
			await act(async () => {
				await fixture.router.navigate({
					href: successorPath,
				});
			});
			expect(fixture.router.state.location.pathname).toBe(successorPath);
			await act(async () => {
				fixture.navigation.resolve();
				fixture.deletion.resolve({
					type: "success",
					value: serializeProjectFn(fixture.commit),
				});
				await vi.waitFor(() =>
					expect(RendererAtomRegistry.get(projectAtom)?.revision).toBe(1),
				);
			});
			expect(
				RendererAtomRegistry.get(projectAtom)?.config.itemById.get("water"),
			).toBeUndefined();
			expect(fixture.router.state.location.pathname).toBe(successorPath);
			expect(fixture.listLoader).not.toHaveBeenCalled();
		},
	);

	it.each([
		{
			force: false,
			history: true,
		},
		{
			force: true,
			history: false,
		},
	])("leaves detail before publishing a deleted item: %o", async (options) => {
		const fixture = await createFixture(options);
		expect(fixture.deleteItemFn).toHaveBeenCalledWith({
			projectId,
			itemUid: "water",
			expectedRevision: 0,
			force: options.force,
		});
		expect(fixture.listLoader).not.toHaveBeenCalled();
		await act(async () => {
			fixture.deletion.resolve({
				type: "success",
				value: serializeProjectFn(fixture.commit),
			});
			await vi.waitFor(() => expect(fixture.listLoader).toHaveBeenCalledOnce());
		});
		expect(fixture.missingFrames).toEqual([]);
		expect(
			fixture.container.querySelector('[data-ui="EditorItemDeleteConfirm"]'),
		).not.toBeNull();

		await act(async () => fixture.navigation.resolve());
		expect(fixture.router.state.location.pathname).toBe(listPath);
		expect(fixture.router.history.length).toBe(options.history ? 2 : 1);
		expect(fixture.container.querySelector('[data-ui="TestItemList"]')).not.toBeNull();
		expect(RendererAtomRegistry.get(projectAtom)?.revision).toBe(1);
		expect(RendererAtomRegistry.get(projectAtom)?.config.itemById.get("water")).toBeUndefined();
		expect(fixture.missingFrames).toEqual([]);
	});

	it("keeps detail and project data when deletion fails", async () => {
		const fixture = await createFixture();
		await act(async () =>
			fixture.deletion.resolve({
				type: "failure",
				error: {
					operation: "delete-item",
					message: "Delete failed.",
				},
			}),
		);
		expect(fixture.container.textContent).toContain("Delete failed.");
		expect(fixture.router.state.location.pathname).toBe(itemPath);
		expect(fixture.listLoader).not.toHaveBeenCalled();
		expect(RendererAtomRegistry.get(projectAtom)?.revision).toBe(0);
		expect(fixture.missingFrames).toEqual([]);
	});
});

beforeAll(() => {
	Effect.runSync(RendererRuntime.installFx(TestRendererLayer));
	RendererRuntime.runSync(Effect.void);
});
afterAll(() => RendererRuntime.dispose());
