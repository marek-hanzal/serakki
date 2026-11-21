import { routeTree } from "~studio/routeTree.gen";
// @vitest-environment jsdom
import { LoadingScreen } from "~/primitive/ui/LoadingScreen";
import { resolveRouteViewTransitionTypesFx } from "~studio/application-shell/fx/resolveRouteViewTransitionTypesFx";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { createSerakkiRouterFx } from "~/application-shell/fx/createSerakkiRouterFx";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";

const routerFn = () =>
	Effect.runSync(
		createSerakkiRouterFx({
			routeTree,
			pendingComponent: LoadingScreen,
			rendererRuntime: RendererRuntime,
			retainAppRoutes: true,
			resolveViewTransitionTypesFx: resolveRouteViewTransitionTypesFx,
		}),
	);

describe("exact identity route transport", () => {
	it.each([
		{
			projectId: "\ud800",
			itemUid: 1,
		},
		{
			projectId: "..",
			itemUid: 0xffff_ffff,
		},
		{
			projectId: "~literal",
			itemUid: 101,
		},
	])("keeps nested identities %j intact through a real URL and route matching", (params) => {
		const router = routerFn();
		const location = router.buildLocation({
			to: "/studio/$projectId/items/$itemUid/detail/$sectionId",
			params: {
				...params,
				sectionId: "identity",
			},
		});
		const pathname = new URL(location.href, "https://serakki.test").pathname;
		if (params.projectId.includes(".")) expect(pathname).not.toContain(".");
		const matches = router.matchRoutes(
			pathname,
			{},
			{
				throwOnError: true,
			},
		);
		expect(matches.at(-1)?.params).toMatchObject({
			...params,
			sectionId: "identity",
		});
	});

	it("preserves sibling section parameters when decoding resource and Space identities", () => {
		const router = routerFn();
		for (const to of [
			"/studio/$projectId/audio/$audioType/$resourceUid/$sectionId",
		] as const) {
			const params = {
				projectId: "~project",
				audioType: "music" as const,
				resourceUid: 51,
				sectionId: "edit",
			};
			const location = router.buildLocation({
				to,
				params,
			});
			expect(
				router
					.matchRoutes(
						location.pathname,
						{},
						{
							throwOnError: true,
						},
					)
					.at(-1)?.params,
			).toMatchObject(params);
		}
		const params = {
			projectId: "~project",
			spaceUid: 21,
			sectionId: "board",
		};
		const location = router.buildLocation({
			to: "/studio/$projectId/spaces/$spaceUid/detail/$sectionId",
			params,
		});
		expect(
			router
				.matchRoutes(
					location.pathname,
					{},
					{
						throwOnError: true,
					},
				)
				.at(-1)?.params,
		).toMatchObject(params);
	});

	it("keeps creation distinct from editing a saved Space with a numeric identity", () => {
		const router = routerFn();
		const params = {
			projectId: "project",
			spaceUid: 22,
			sectionId: "general",
		};
		const edit = router.buildLocation({
			to: "/studio/$projectId/spaces/$spaceUid/form/$sectionId",
			params,
		});
		const create = router.buildLocation({
			to: "/studio/$projectId/spaces/new/$sectionId",
			params: {
				projectId: params.projectId,
				sectionId: params.sectionId,
			},
		});
		expect(
			router
				.matchRoutes(
					edit.pathname,
					{},
					{
						throwOnError: true,
					},
				)
				.at(-1),
		).toMatchObject({
			routeId: "/_app/studio/$projectId/spaces/$spaceUid/form/$sectionId",
			params,
		});
		expect(
			router
				.matchRoutes(
					create.pathname,
					{},
					{
						throwOnError: true,
					},
				)
				.at(-1)?.routeId,
		).toBe("/_app/studio/$projectId/spaces/new/$sectionId");
	});

	it("rejects malformed identity segments before a loader can receive them", () => {
		const router = routerFn();
		for (const segment of [
			"~broken",
			"~null",
		]) {
			expect(() =>
				router.matchRoutes(
					`/studio/${encodeURIComponent(segment)}/items/list`,
					{},
					{
						throwOnError: true,
					},
				),
			).toThrow("Invalid route identity.");
		}
	});
});
