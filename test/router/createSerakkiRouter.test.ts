// @vitest-environment jsdom
import { LoadingScreen } from "~/ui/ui/LoadingScreen";

import { Effect } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createSerakkiRouterFx } from "~/application-shell/fx/createSerakkiRouterFx";
import {
	createTestRendererRuntime,
	UnavailableEditorProjectRepository,
} from "~test/support/createTestRendererRuntime";

const originalUrl = window.location.href;
const runtimes: Array<ReturnType<typeof createTestRendererRuntime>["rendererRuntime"]> = [];

const createRouter = () => {
	const { rendererRuntime } = createTestRendererRuntime({
		createResourceFx: () => Effect.never,
		editorProjectRepository: {
			...UnavailableEditorProjectRepository,
			readProjectFx: () => Effect.succeed(null),
		},
	});
	runtimes.push(rendererRuntime);
	return Effect.runSync(
		createSerakkiRouterFx({
			pendingComponent: LoadingScreen,
			rendererRuntime,
		}),
	);
};

afterEach(async () => {
	for (const runtime of runtimes.splice(0)) await runtime.dispose();
	vi.restoreAllMocks();
	window.history.replaceState(null, "", originalUrl);
});

describe("createSerakkiRouterFx", () => {
	it.each([
		"/editor-demo/",
		"/%65ditor-demo/",
	])("keeps tool navigation inside the physical demo entry %s", async (entryPath) => {
		window.history.replaceState(null, "", entryPath);
		const entryUrl = window.location.href;
		const router = createRouter();
		router.update({
			context: {
				...router.options.context,
				editorDemoActivationFx: Effect.succeed({
					demoProjectId: "project",
					rendererRuntime: router.options.context.rendererRuntime,
				}),
			},
		});
		await router.load();
		expect(router.state.location.pathname).toBe(
			"/editor-demo/studio/project/editor/items/list",
		);
		await router.navigate({
			to: "/editor-demo/studio/$projectId/images",
			params: {
				projectId: "project",
			},
		});
		expect(router.state.location.pathname).toBe("/editor-demo/studio/project/images");
		expect(window.location.href).toBe(entryUrl);
	});
});
