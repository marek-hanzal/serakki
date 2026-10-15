// @vitest-environment jsdom
import { createMemoryHistory } from "@tanstack/react-router";
import { Effect, Exit, Scope } from "effect";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { createStudioRouterFx } from "../../../web/studio/src/studio-entry/ui/createStudioRouterFx";
import {
	editorTestConfig,
	editorTestResources,
} from "~test/project-authoring/support/editorTestPayload";

const project = {
	projectId: "~studio.v2 /?%# 🦄\ud800",
	title: editorTestConfig.meta.title,
	version: {
		major: 1,
		minor: 0,
	},
	revision: 1,
	createdAtMs: 1,
	updatedAtMs: 1,
	config: editorTestConfig,
	resources: editorTestResources,
};
const requests: string[] = [];
const scope = Effect.runSync(Scope.make());
let router: Effect.Success<ReturnType<typeof createStudioRouterFx>>;

beforeAll(async () => {
	vi.stubEnv("VITE_SERAKKI_API_URL", "https://api.serakki.test/api");
	const responses = new Map<string, unknown>([
		[
			"/api/client/open",
			null,
		],
		[
			"/api/client/close",
			null,
		],
		[
			"/api/projects/status",
			{
				type: "ready",
			},
		],
		[
			"/api/projects/list",
			{
				type: "success",
				value: [
					{
						type: "invalid",
						root: "blocked",
						title: "Blocked project",
						validationError: "Invalid source",
					},
					{
						type: "valid",
						ownership: "managed",
						project: {
							projectId: project.projectId,
							title: project.title,
							version: project.version,
							createdAtMs: 1,
							updatedAtMs: 1,
						},
					},
				],
			},
		],
		[
			"/api/projects/read",
			{
				type: "success",
				value: project,
			},
		],
		[
			"/api/projects/notes/list",
			{
				type: "success",
				value: [],
			},
		],
		[
			"/api/projects/idle",
			{
				type: "success",
				value: null,
			},
		],
	]);
	const fetchFn: typeof fetch = async (input) => {
		const path = new URL(input instanceof Request ? input.url : String(input)).pathname;
		requests.push(path);
		if (!responses.has(path)) throw new Error(`Unexpected Studio request: ${path}`);
		return Response.json(responses.get(path));
	};
	router = await Effect.runPromise(
		createStudioRouterFx({
			fetchFn,
			myUrl: "https://my.serakki.test/",
		}).pipe(Effect.provideService(Scope.Scope, scope)),
	);
	router.update({
		history: createMemoryHistory({
			initialEntries: [
				"/",
			],
		}),
	});
});
afterAll(async () => {
	await Effect.runPromise(Scope.close(scope, Exit.void));
});

it("selects the first valid catalog project at root and replaces entry with its typed canonical path", async () => {
	await router.load();
	expect(requests.filter((path) => path.endsWith("/projects/list"))).toHaveLength(1);
	expect(router.state.location.pathname).toBe(
		router.buildLocation({
			to: "/editor/$projectId/editor/items/list",
			params: {
				projectId: project.projectId,
			},
			search: {},
		}).pathname,
	);
	expect(
		router.state.matches.find((match) => match.routeId === "/editor/$projectId")?.params,
	).toMatchObject({
		projectId: project.projectId,
	});
});

it("recognizes exact deep project identities through canonical route params and retains native Editor search", () => {
	for (const projectId of [
		"123",
		"true",
		'"json"',
		"project.v2",
		".",
		"..",
		project.projectId,
	]) {
		const location = router.buildLocation({
			to: "/editor/$projectId/editor/items/$itemUid/form/$sectionId",
			params: {
				projectId,
				itemUid: "water",
				sectionId: "identity",
			},
			search: {
				defaultTitle: "true",
				lineUid: '"json"',
				input: 2,
				create: true,
			},
		});
		const matches = router.matchRoutes(location.pathname, location.search);
		expect(
			matches.find((match) => match.routeId === "/editor/$projectId")?.params,
		).toMatchObject({
			projectId,
		});
		expect(router.options.parseSearch(location.searchStr)).toMatchObject({
			defaultTitle: "true",
			lineUid: '"json"',
			input: 2,
			create: true,
		});
	}
});
