// @vitest-environment jsdom

import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	Outlet,
	RouterProvider,
} from "@tanstack/react-router";
import { Result } from "effect";
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it } from "vitest";
import { decodeRouteIdFn } from "~/application-shell/fn/decodeRouteIdFn";
import { encodeRouteIdFn } from "~/application-shell/fn/encodeRouteIdFn";
import { useEditorActiveWorkspace } from "~/authoring-shell/ui/useEditorActiveWorkspace";
import { StudioEntryProvider } from "~/editor-entry/ui/StudioEntryProvider";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
	for (const cleanupFn of cleanups.splice(0)) await cleanupFn();
	document.body.replaceChildren();
});
const gateFn = () => {
	let resolveFn = () => {};
	const promise = new Promise<void>((resolve) => {
		resolveFn = resolve;
	});
	return {
		promise,
		resolveFn,
	};
};
const mountFn = async (
	projectId = "project",
	entry:
		| "/desktop/studio/$projectId"
		| "/my/studio/$projectId"
		| "/editor-demo/studio/$projectId" = "/desktop/studio/$projectId",
) => {
	const artwork = gateFn();
	const started = gateFn();
	let showProbeFn: ((shown: boolean) => void) | undefined;
	const Probe = () => {
		const { activeWorkspace, transitioningWorkspace } = useEditorActiveWorkspace(projectId);
		return (
			<output
				data-ui="WorkspaceProjection"
				data-active-workspace={activeWorkspace ?? ""}
				data-transitioning-workspace={transitioningWorkspace ?? ""}
			/>
		);
	};
	const rootRoute = createRootRoute({
		component: () => {
			const [shown, setShownFn] = useState(false);
			showProbeFn = setShownFn;
			return (
				<>
					<StudioEntryProvider value={entry}>
						{shown ? <Probe /> : null}
					</StudioEntryProvider>
					<Outlet />
				</>
			);
		},
	});
	const project = createRoute({
		getParentRoute: () => rootRoute,
		path: entry,
		params: {
			parse: ({ projectId }) => ({
				projectId: Result.getOrThrowWith(
					decodeRouteIdFn(projectId),
					(message) => new Error(message),
				),
			}),
			stringify: ({ projectId }) => ({
				projectId: encodeRouteIdFn(projectId),
			}),
		},
		component: Outlet,
	});
	const build = createRoute({
		getParentRoute: () => project,
		path: "build",
		component: () => <p>Build</p>,
	});
	const artworkRoute = createRoute({
		getParentRoute: () => project,
		path: "artwork",
		loader: () => {
			started.resolveFn();
			return artwork.promise;
		},
		component: () => <p>Artwork</p>,
	});
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			project.addChildren([
				build,
				artworkRoute,
			]),
		]),
		history: createMemoryHistory({
			initialEntries: [
				`${entry.replace("$projectId", encodeURIComponent(encodeRouteIdFn(projectId)))}/build`,
			],
		}),
		defaultPendingMs: 60_000,
	});
	await router.load();
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	let navigation: Promise<void> | undefined;
	cleanups.push(async () => {
		artwork.resolveFn();
		await act(async () => {
			await navigation;
			root.unmount();
		});
	});
	await act(async () => root.render(<RouterProvider router={router} />));
	return {
		router,
		started: started.promise,
		finishFn: artwork.resolveFn,
		navigateFn: (targetProject = projectId) => {
			navigation = router.navigate({
				to: artworkRoute.fullPath,
				params: {
					projectId: targetProject,
				},
			});
			return navigation;
		},
		showProbeFn: (shown: boolean) => {
			if (showProbeFn === undefined) throw new Error("Missing routed projection host.");
			showProbeFn(shown);
		},
		readFn: () => {
			const probe = container.querySelector<HTMLElement>('[data-ui="WorkspaceProjection"]');
			if (probe === null) throw new Error("Missing workspace projection.");
			return {
				activeWorkspace: probe.dataset.activeWorkspace || undefined,
				transitioningWorkspace: probe.dataset.transitioningWorkspace || undefined,
			};
		},
	};
};

it("mounts and remounts from navigation already accepted by the router while its workspace loader waits", async () => {
	const fixture = await mountFn();
	let navigation: Promise<void> | undefined;
	await act(async () => {
		navigation = fixture.navigateFn();
	});
	await fixture.started;
	expect(fixture.router.state.status).toBe("pending");
	await act(async () => fixture.showProbeFn(true));
	expect(fixture.readFn()).toEqual({
		activeWorkspace: "artwork",
		transitioningWorkspace: "artwork",
	});
	await act(async () => fixture.showProbeFn(false));
	await act(async () => fixture.showProbeFn(true));
	expect(fixture.readFn()).toEqual({
		activeWorkspace: "artwork",
		transitioningWorkspace: "artwork",
	});
	await act(async () => {
		fixture.finishFn();
		await navigation;
	});
	expect(fixture.readFn()).toEqual({
		activeWorkspace: "artwork",
		transitioningWorkspace: undefined,
	});
});

it.each([
	[
		"/desktop/studio/$projectId",
		"project.with.dot",
	],
	[
		"/my/studio/$projectId",
		"~project",
	],
	[
		"/editor-demo/studio/$projectId",
		"project.with.dot",
	],
] as const)("matches the decoded project identity under %s", async (entry, projectId) => {
	const fixture = await mountFn(projectId, entry);
	await act(async () => fixture.showProbeFn(true));
	expect(fixture.readFn()).toEqual({
		activeWorkspace: "build",
		transitioningWorkspace: undefined,
	});
	let navigation: Promise<void> | undefined;
	await act(async () => {
		navigation = fixture.navigateFn();
	});
	await fixture.started;
	expect(fixture.readFn()).toEqual({
		activeWorkspace: "artwork",
		transitioningWorkspace: "artwork",
	});
	await act(async () => {
		fixture.finishFn();
		await navigation;
	});
	expect(fixture.readFn()).toEqual({
		activeWorkspace: "artwork",
		transitioningWorkspace: undefined,
	});
});

it("retains only this project's resolved workspace during an accepted navigation to another project", async () => {
	const fixture = await mountFn();
	await act(async () => fixture.showProbeFn(true));
	let navigation: Promise<void> | undefined;
	await act(async () => {
		navigation = fixture.navigateFn("another-project");
	});
	await fixture.started;
	expect(fixture.readFn()).toEqual({
		activeWorkspace: "build",
		transitioningWorkspace: undefined,
	});
	await act(async () => {
		fixture.finishFn();
		await navigation;
	});
	expect(fixture.readFn()).toEqual({
		activeWorkspace: undefined,
		transitioningWorkspace: undefined,
	});
});
