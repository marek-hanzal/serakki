// long-file: 266 lines; five Studio project route lifecycle scenarios on one route harness: hidden-target opening, project switching, failed replacement, stale loader data and terminal reload.
// @vitest-environment jsdom

import { StudioTestUids as U } from "~test/project-authoring/support/studioTestPayload";
import { Deferred, Effect, SubscriptionRef } from "effect";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
	createStudioProjectRouteHarness,
	setUpStudioProjectRouteTest,
	tearDownStudioProjectRouteTest,
} from "~test/router/StudioProjectRouteLifecycle.test/createStudioProjectRouteHarness";
import { syncStudioBoardGameFx } from "~studio/studio-board/fx/syncStudioBoardGameFx";

beforeEach(setUpStudioProjectRouteTest);
afterEach(tearDownStudioProjectRouteTest);

describe("Studio project route lifecycle", () => {
	it("opens an exact hidden Condition for inspection and repair, and redirects untargeted visits", async () => {
		const harness = await createStudioProjectRouteHarness();
		Effect.runSync(Deferred.succeed(harness.releaseProjectA, undefined));
		const { router } = harness;
		await router.load();
		const params = {
			projectId: "project-a",
			itemUid: U.water,
			sectionId: "conditions",
		};
		const conditionUid = U.daytime;
		for (const [mode, to] of [
			[
				"detail",
				"/studio/$projectId/items/$itemUid/detail/$sectionId",
			],
			[
				"form",
				"/studio/$projectId/items/$itemUid/form/$sectionId",
			],
		] as const) {
			await router.navigate({
				to,
				params,
				search: {
					conditionUid,
				},
			});
			expect(router.state.location.pathname).toBe(
				`/studio/project-a/items/${U.water}/${mode}/conditions`,
			);
			expect(router.state.matches.at(-1)?.search).toMatchObject({
				conditionUid,
			});
			await router.navigate({
				to,
				params,
				search: {},
			});
			expect(router.state.location.pathname).toBe(
				`/studio/project-a/items/${U.water}/${mode}/identity`,
			);
		}
	});

	it("discards project A before publishing project B and releases B on leave", async () => {
		const harness = await createStudioProjectRouteHarness();
		await harness.router.load();
		await expect
			.poll(() => harness.events)
			.toEqual([
				"create-project-a-r1",
			]);

		await harness.router.navigate({
			to: "/studio/$projectId/board",
			params: {
				projectId: "project-b",
			},
		});
		await expect.poll(() => harness.events).toContain("release-start-project-a-r1");
		expect(harness.events).not.toContain("create-project-b-r1");

		Effect.runSync(Deferred.succeed(harness.releaseProjectA, undefined));
		await expect
			.poll(() => harness.events)
			.toEqual([
				"create-project-a-r1",
				"release-start-project-a-r1",
				"release-end-project-a-r1",
				"create-project-b-r1",
			]);
		await expect
			.poll(() =>
				harness.rendererRuntime.runPromise(SubscriptionRef.get(harness.owner.state)),
			)
			.toMatchObject({
				type: "ready",
				resource: {
					game: {
						projectId: "project-b",
						projectRevision: 1,
					},
				},
			});

		await harness.router.navigate({
			to: "/projects",
		});
		await expect
			.poll(() =>
				harness.rendererRuntime.runPromise(SubscriptionRef.get(harness.owner.state)),
			)
			.toEqual({
				type: "idle",
			});
		expect(harness.events).toEqual([
			"create-project-a-r1",
			"release-start-project-a-r1",
			"release-end-project-a-r1",
			"create-project-b-r1",
			"release-start-project-b-r1",
			"release-end-project-b-r1",
		]);
	});

	it("discards project A when the replacement project cannot be loaded", async () => {
		const harness = await createStudioProjectRouteHarness();
		Effect.runSync(Deferred.succeed(harness.releaseProjectA, undefined));
		await harness.router.load();
		await expect
			.poll(() => harness.events)
			.toEqual([
				"create-project-a-r1",
			]);

		await harness.router.navigate({
			to: "/studio/$projectId/board",
			params: {
				projectId: "missing",
			},
		});
		await expect
			.poll(() =>
				harness.rendererRuntime.runPromise(SubscriptionRef.get(harness.owner.state)),
			)
			.toEqual({
				type: "idle",
			});
		expect(harness.events).toEqual([
			"create-project-a-r1",
			"release-start-project-a-r1",
			"release-end-project-a-r1",
		]);

		await harness.router.navigate({
			to: "/projects",
		});
		expect(
			await harness.rendererRuntime.runPromise(SubscriptionRef.get(harness.owner.state)),
		).toEqual({
			type: "idle",
		});
		expect(harness.events).toHaveLength(3);
	});

	it("ignores stale loader data after the canonical project advances", async () => {
		const harness = await createStudioProjectRouteHarness();
		Effect.runSync(Deferred.succeed(harness.releaseProjectA, undefined));
		await harness.router.load();
		await expect
			.poll(() => harness.syncRequests)
			.toEqual([
				"project-a-r1",
			]);

		await harness.rendererRuntime.runPromise(
			syncStudioBoardGameFx({
				...harness.projectA,
				updatedAtMs: 2,
				revision: 2,
			}),
		);
		const revisionTwoEvents = [
			"create-project-a-r1",
			"release-start-project-a-r1",
			"release-end-project-a-r1",
			"create-project-a-r2",
		];
		expect(harness.events).toEqual(revisionTwoEvents);

		await harness.router.navigate({
			to: "/studio/$projectId/items/list",
			params: {
				projectId: "project-a",
			},
		});
		await expect
			.poll(() => harness.syncRequests)
			.toEqual([
				"project-a-r1",
				"project-a-r2",
				"project-a-r1",
			]);
		expect(harness.events).toEqual(revisionTwoEvents);
		const state = await harness.rendererRuntime.runPromise(
			SubscriptionRef.get(harness.owner.state),
		);
		expect(state.type).toBe("ready");
		if (state.type !== "ready") throw new Error("Revision 2 is not ready.");
		expect(state.resource.game.projectRevision).toBe(2);

		await harness.router.navigate({
			to: "/projects",
		});
		await expect
			.poll(() =>
				harness.rendererRuntime.runPromise(SubscriptionRef.get(harness.owner.state)),
			)
			.toEqual({
				type: "idle",
			});
	});

	it("reloads the project route after a terminal repository replacement", async () => {
		const harness = await createStudioProjectRouteHarness();
		Effect.runSync(Deferred.succeed(harness.releaseProjectA, undefined));
		await harness.router.load();
		await expect
			.poll(() => harness.syncRequests)
			.toEqual([
				"project-a-r1",
			]);
		harness.setProject({
			...harness.projectA,
			revision: 2,
			updatedAtMs: 2,
		});

		await harness.router.invalidate();

		await expect
			.poll(() => harness.syncRequests)
			.toEqual([
				"project-a-r1",
				"project-a-r2",
			]);
		await expect
			.poll(() =>
				harness.rendererRuntime.runPromise(SubscriptionRef.get(harness.owner.state)),
			)
			.toMatchObject({
				type: "ready",
				resource: {
					game: {
						projectId: "project-a",
						projectRevision: 2,
					},
				},
			});
		expect(harness.events).toEqual([
			"create-project-a-r1",
			"release-start-project-a-r1",
			"release-end-project-a-r1",
			"create-project-a-r2",
		]);
	});
});
