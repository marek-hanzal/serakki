// @vitest-environment jsdom
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
} from "@tanstack/react-router";
import { expect, it, vi } from "vitest";

it("settles rejected Studio navigation without settling an accepted neighboring request", async () => {
	const studio = Promise.withResolvers<void>();
	const other = Promise.withResolvers<void>();
	const cancellation = Promise.withResolvers<boolean>();
	const studioStartedFn = vi.fn();
	const otherStartedFn = vi.fn();
	const blockedFn = vi.fn();
	const studioSettledFn = vi.fn();
	const otherSettledFn = vi.fn();
	const root = createRootRoute();
	const rootApp = createRoute({
		getParentRoute: () => root,
		id: "_app",
	});
	const router = createRouter({
		routeTree: root.addChildren([
			rootApp.addChildren([
				createRoute({
					getParentRoute: () => root,
					path: "/",
				}),
				createRoute({
					getParentRoute: () => rootApp,
					path: "/studio/$projectId/items/list",
					beforeLoad: () => {
						studioStartedFn();
						return studio.promise;
					},
				}),
				createRoute({
					getParentRoute: () => root,
					path: "/about",
					beforeLoad: () => {
						otherStartedFn();
						return other.promise;
					},
				}),
				createRoute({
					getParentRoute: () => root,
					path: "/settings",
				}),
			]),
		]),
		history: createMemoryHistory({
			initialEntries: [
				"/",
			],
		}),
	});
	// A committed native history entry triggers the same load boundary as the UI adapter.
	const stopHistoryFn = router.history.subscribe(
		({ action }) =>
			void router.load({
				action,
			}),
	);
	let holdCancellation = false;
	const stopBlockerFn = router.history.block({
		enableBeforeUnload: false,
		blockerFn: ({ nextLocation }) => {
			if (nextLocation.pathname !== "/settings") return false;
			blockedFn();
			return holdCancellation ? cancellation.promise : true;
		},
	});
	const requests: Promise<void>[] = [];
	try {
		await router.load();
		const first = router
			.navigate({
				to: "/studio/$projectId/items/list",
				params: {
					projectId: "pending-workshop",
				},
			})
			.then(studioSettledFn);
		requests.push(first);
		await vi.waitFor(() => expect(studioStartedFn).toHaveBeenCalledOnce());
		await router.navigate({
			to: "/settings",
		});
		expect(blockedFn).toHaveBeenCalledOnce();
		expect(studioSettledFn).not.toHaveBeenCalled();
		studio.resolve();
		await first;
		expect(router.state.location.pathname).toBe("/studio/pending-workshop/items/list");

		// A late rejection must settle its captured commit rather than the new request.
		holdCancellation = true;
		const rejected = router.navigate({
			to: "/settings",
		});
		requests.push(rejected);
		await vi.waitFor(() => expect(blockedFn).toHaveBeenCalledTimes(2));
		const successor = router
			.navigate({
				to: "/about",
			})
			.then(otherSettledFn);
		requests.push(successor);
		await vi.waitFor(() => expect(otherStartedFn).toHaveBeenCalledOnce());
		cancellation.resolve(true);
		await rejected;
		expect(otherSettledFn).not.toHaveBeenCalled();
		other.resolve();
		await successor;
		expect(router.state.location.pathname).toBe("/about");
	} finally {
		studio.resolve();
		other.resolve();
		cancellation.resolve(true);
		await Promise.allSettled(requests);
		stopBlockerFn();
		stopHistoryFn();
		router.history.destroy();
	}
});
