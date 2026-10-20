// @vitest-environment jsdom
import { LoadingScreen } from "~/ui/ui/LoadingScreen";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { createSerakkiRouterFx } from "~/application-shell/fx/createSerakkiRouterFx";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";

const routerFn = () =>
	Effect.runSync(
		createSerakkiRouterFx({
			pendingComponent: LoadingScreen,
			rendererRuntime: RendererRuntime,
		}),
	);

describe("exact identity route transport", () => {
	it.each([
		{
			projectId: "\ud800",
			itemUid: "\udc00",
		},
		{
			projectId: "..",
			itemUid: "~percent%\\and/slash",
		},
		{
			projectId: "~literal",
			itemUid: "\ufffd",
		},
		{
			projectId: "world.v2",
			itemUid: "item.js",
		},
	])("keeps nested identities %j intact through a real URL and route matching", (params) => {
		const router = routerFn();
		const location = router.buildLocation({
			to: "/desktop/studio/$projectId/editor/items/$itemUid/detail/$sectionId",
			params: {
				...params,
				sectionId: "identity",
			},
		});
		const pathname = new URL(location.href, "https://serakki.test").pathname;
		if (params.projectId.includes(".") || params.itemUid.includes("."))
			expect(pathname).not.toContain(".");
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

	it("preserves sibling section parameters when decoding resource and Template identities", () => {
		const router = routerFn();
		for (const to of [
			"/desktop/studio/$projectId/music/$resourceUid/$sectionId",
			"/desktop/studio/$projectId/sfx/$resourceUid/$sectionId",
		] as const) {
			const params = {
				projectId: "~project",
				resourceUid: "\udc00",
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
			templateUid: "\ud800",
			sectionId: "board",
		};
		const location = router.buildLocation({
			to: "/desktop/studio/$projectId/templates/$templateUid/detail/$sectionId",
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

	it("keeps creation distinct from editing a saved Template whose identity is new", () => {
		const router = routerFn();
		const params = {
			projectId: "project",
			templateUid: "new",
			sectionId: "general",
		};
		const edit = router.buildLocation({
			to: "/desktop/studio/$projectId/templates/$templateUid/form/$sectionId",
			params,
		});
		const create = router.buildLocation({
			to: "/desktop/studio/$projectId/templates/new/$sectionId",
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
			routeId: "/desktop/studio/$projectId/templates/$templateUid/form/$sectionId",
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
		).toBe("/desktop/studio/$projectId/templates/new/$sectionId");
	});

	it("retains exact package identity across the load and Game routes", () => {
		const router = routerFn();
		for (const to of [
			"/desktop/action/load-game/$packageId",
			"/desktop/game/$packageId/board",
		] as const) {
			const location = router.buildLocation({
				to,
				params: {
					packageId: "package:\ud800",
				},
			});
			const matches = router.matchRoutes(
				location.pathname,
				{},
				{
					throwOnError: true,
				},
			);
			expect(matches.at(-1)?.params).toMatchObject({
				packageId: "package:\ud800",
			});
		}
	});

	it("rejects malformed identity segments before a loader can receive them", () => {
		const router = routerFn();
		for (const segment of [
			"~broken",
			"~null",
			'~""',
		]) {
			expect(() =>
				router.matchRoutes(
					`/desktop/studio/${encodeURIComponent(segment)}/editor/items/list`,
					{},
					{
						throwOnError: true,
					},
				),
			).toThrow("Invalid route identity.");
		}
	});
});
