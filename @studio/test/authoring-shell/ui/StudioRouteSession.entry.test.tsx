// @vitest-environment jsdom
import {
	browserProject,
	mountFn,
	mountStudioRouteSessionFx,
	readProjectFn,
	scopes,
} from "./StudioRouteSession.test/fixture";
import {
	createBrowserHistory,
	createMemoryHistory,
	type RouterHistory,
} from "@tanstack/react-router";
import { Effect, Exit, Result, Scope } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act } from "react";
import { expect, it, vi } from "vitest";
import { encodeRouteIdFn } from "~/application-shell/fn/encodeRouteIdFn";
import { decodeRouteIdFn } from "~/application-shell/fn/decodeRouteIdFn";
import { StudioTestUids as U } from "~test/project-authoring/support/studioTestPayload";

it("cold mounts the real Item form through exact route identity before any desktop route initialization, using the selected host over a decoy caller registry", async () => {
	const element = document.createElement("div");
	document.body.append(element);
	const scope = Effect.runSync(Scope.make());
	scopes.push(scope);
	const decoy = AtomRegistry.make();
	try {
		await act(async () => {
			const router = await Effect.runPromise(
				mountStudioRouteSessionFx({
					element,
					history: createMemoryHistory({
						initialEntries: [
							`/studio/independent%20project/items/${U.water}/form/identity?query=water`,
						],
					}),
					navigation: {
						leaveFn: async () => undefined,
					},
				}).pipe(
					Effect.provideService(Scope.Scope, scope),
					Effect.provideService(AtomRegistry.AtomRegistry, decoy),
				),
			);
			await router.load();
		});
		await vi.waitFor(() =>
			expect(document.querySelector('[data-ui="StudioShell"]')).not.toBeNull(),
		);
		await vi.waitFor(() =>
			expect(document.querySelector('[data-ui="StudioItemForm"]')).not.toBeNull(),
		);
		expect(readProjectFn).toHaveBeenCalledWith("independent project");
		expect(Reflect.get(window, "serakkiStudio")).toBeUndefined();
	} finally {
		decoy.dispose();
	}
});

it("preserves the exact launcher project identity through browser history and restores its workspace after remount", async () => {
	const targetProject = browserProject;
	const originalUrl = window.location.href;
	const entryUrl = new URL(
		`/?${new URLSearchParams({
			projectId: encodeRouteIdFn(targetProject.projectId),
		})}`,
		window.location.origin,
	);
	const queryId = Result.getOrThrowWith(
		decodeRouteIdFn(entryUrl.searchParams.get("projectId") ?? ""),
		(message) => new Error(message),
	);
	expect(queryId).toBe(targetProject.projectId);
	const encodedId = encodeURIComponent(encodeRouteIdFn(queryId));
	window.history.replaceState(null, "", `/studio/${encodedId}/items/${U.water}/form/identity`);
	const history = createBrowserHistory();
	let reopenedHistory: RouterHistory | undefined;
	try {
		const first = await mountFn(history);
		await act(async () => {
			await first.router.load();
		});
		await vi.waitFor(() =>
			expect(document.querySelector('[data-ui="StudioItemForm"]')).not.toBeNull(),
		);
		expect(readProjectFn).toHaveBeenLastCalledWith(targetProject.projectId);
		await act(async () => {
			await first.router.navigate({
				to: "/studio/$projectId",
				params: {
					projectId: targetProject.projectId,
				},
			});
		});
		await vi.waitFor(() =>
			expect(document.querySelector('[data-ui="StudioDashboard"]')).not.toBeNull(),
		);
		expect(
			document
				.querySelector('[data-workspace-id="dashboard"]')
				?.getAttribute("data-ui-current"),
		).toBe("true");
		const itemsLink = document.querySelector<HTMLAnchorElement>(
			'[data-ui="StudioDashboard"] [data-action="open workspace items"]',
		);
		if (itemsLink === null) throw new Error("Missing dashboard Items destination.");
		const dashboardPath = window.location.pathname;
		await act(async () => itemsLink.click());
		await vi.waitFor(() =>
			expect(
				first.router.state.matches.some(
					(match) => match.routeId === "/_app/studio/$projectId/items/list",
				),
			).toBe(true),
		);
		expect(
			document
				.querySelector('[data-ui="StudioWorkspaceGroup"][data-workspace-group="game"]')
				?.getAttribute("data-ui-current"),
		).toBe("true");
		expect(
			document
				.querySelector('[data-workspace-id="dashboard"]')
				?.getAttribute("data-ui-current"),
		).toBe("false");
		const backLink = document.querySelector<HTMLAnchorElement>('[data-action="go back"]');
		if (backLink === null) throw new Error("Missing Items Back link.");
		await act(async () => {
			backLink.click();
			await vi.waitFor(() => expect(window.location.pathname).toBe(dashboardPath));
		});
		await vi.waitFor(() =>
			expect(document.querySelector('[data-ui="StudioDashboard"]')).not.toBeNull(),
		);
		await act(async () => {
			await first.router.navigate({
				to: "/studio/$projectId/images",
				params: {
					projectId: targetProject.projectId,
				},
			});
		});
		const savedPath = window.location.pathname;
		await act(async () => {
			await Effect.runPromise(Scope.close(first.scope, Exit.void));
		});
		history.destroy();
		reopenedHistory = createBrowserHistory();
		const reopened = await mountFn(reopenedHistory);
		await act(async () => {
			await reopened.router.load();
		});
		await vi.waitFor(() =>
			expect(document.querySelector('[data-ui="StudioImageManager"]')).not.toBeNull(),
		);
		const params = reopened.router.state.matches.find(
			(entry) => entry.routeId === "/_app/studio/$projectId",
		)?.params;
		expect(params !== undefined && "projectId" in params ? params.projectId : undefined).toBe(
			targetProject.projectId,
		);
		expect(window.location.pathname).toBe(savedPath);
	} finally {
		history.destroy();
		reopenedHistory?.destroy();
		window.history.replaceState(null, "", originalUrl);
	}
});

it("returns a failed project load through the selected host instead of a Launcher route", async () => {
	const { router, leaveFn } = await mountFn("/studio/missing/items/list");
	await act(async () => {
		await router.load();
	});
	await vi.waitFor(() =>
		expect(document.querySelector('[data-ui="StudioProjectErrorPage"]')).not.toBeNull(),
	);
	const back = document.querySelector<HTMLButtonElement>(
		'[data-ui="StudioProjectErrorPage"] button',
	);
	if (back === null) throw new Error("Project recovery is missing.");
	await act(async () => {
		back.click();
	});
	expect(leaveFn).toHaveBeenCalledExactlyOnceWith("back", expect.any(AbortSignal));
	expect(router.state.location.pathname).toBe("/studio/missing/items/list");
});
