// @vitest-environment jsdom

import { Deferred, Effect, SubscriptionRef } from "effect";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
	createStudioProjectRouteHarness,
	setUpStudioProjectRouteTest,
	tearDownStudioProjectRouteTest,
} from "~test/router/StudioProjectRouteLifecycle.test/createStudioProjectRouteHarness";

vi.mock("virtual:registration-artwork", () => ({
	portal: "/portal.avif",
	companion: "/companion.avif",
	kit: "/kit.avif",
	lantern: "/lantern.avif",
}));

beforeEach(setUpStudioProjectRouteTest);
afterEach(tearDownStudioProjectRouteTest);

it("revalidates a cached namespace before history can reacquire its Board after Rename", async () => {
	const h = await createStudioProjectRouteHarness();
	Effect.runSync(Deferred.succeed(h.releaseProjectA, undefined));
	await h.router.load();
	await expect.poll(() => h.events).toContain("create-project-a-r1");
	await h.router.navigate({
		to: "/desktop/studio/$projectId/project/detail/$sectionId",
		params: {
			projectId: h.projectA.projectId,
			sectionId: "general",
		},
	});
	expect(h.readRequests).toEqual([
		h.projectA.projectId,
	]);
	const renamed = {
		...h.projectA,
		projectId: "renamed-project",
		config: {
			...h.projectA.config,
			meta: {
				...h.projectA.config.meta,
				id: "renamed-project",
			},
		},
	};
	h.removeProject(h.projectA.projectId);
	h.setProject(renamed);
	await h.router.navigate({
		to: "/desktop/studio/$projectId/project/detail/$sectionId",
		params: {
			projectId: renamed.projectId,
			sectionId: "general",
		},
		replace: true,
	});
	await expect.poll(() => h.events).toContain("create-renamed-project-r1");
	h.router.history.back();
	await h.router.load();
	expect(h.router.state.location.pathname).toBe("/desktop/studio/project-a/board");
	expect(
		h.router.state.matches.find((m) => m.routeId === "/desktop/studio/$projectId"),
	).toMatchObject({
		status: "error",
		error: {
			reason: "project-not-found",
		},
	});
	await expect
		.poll(() => h.rendererRuntime.runPromise(SubscriptionRef.get(h.owner.state)))
		.toEqual({
			type: "idle",
		});
	expect(h.events.filter((event) => event === "create-project-a-r1")).toHaveLength(1);
	expect(h.readRequests).toEqual([
		h.projectA.projectId,
		renamed.projectId,
		h.projectA.projectId,
	]);
});

it("rereads a valid cached project before history acquires its current Board revision", async () => {
	const h = await createStudioProjectRouteHarness();
	Effect.runSync(Deferred.succeed(h.releaseProjectA, undefined));
	await h.router.load();
	await expect.poll(() => h.events).toContain("create-project-a-r1");
	await h.router.navigate({
		to: "/desktop/studio/$projectId/board",
		params: {
			projectId: "project-b",
		},
	});
	await expect.poll(() => h.events).toContain("create-project-b-r1");
	h.setProject({
		...h.projectA,
		revision: 2,
		updatedAtMs: 2,
	});
	h.router.history.back();
	await h.router.load();
	await expect
		.poll(() => h.rendererRuntime.runPromise(SubscriptionRef.get(h.owner.state)))
		.toMatchObject({
			type: "ready",
			resource: {
				game: {
					projectId: h.projectA.projectId,
					projectRevision: 2,
				},
			},
		});
	expect(h.readRequests).toEqual([
		h.projectA.projectId,
		"project-b",
		h.projectA.projectId,
	]);
	expect(h.events.filter((event) => event === "create-project-a-r1")).toHaveLength(1);
});
