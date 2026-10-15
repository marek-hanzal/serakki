// @vitest-environment jsdom
import { Deferred, Effect } from "effect";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { mountBrowserDocumentFx } from "~/application-runtime/fx/mountBrowserDocumentFx";

const state = vi.hoisted<{
	events: string[];
	importGateFn?: () => Promise<void>;
}>(() => ({
	events: [],
}));
vi.mock("@tanstack/react-start/client", () => ({
	StartClient: () => null,
}));
vi.mock("react-dom/client", () => ({
	hydrateRoot: () => {
		state.events.push("root");
		return {
			unmount: () => state.events.push("unmount"),
		};
	},
}));

beforeEach(() => {
	vi.resetModules();
	vi.doMock("../../../web/studio/src/studio-entry/ui/createStudioRouterFx", async () => {
		state.events.push("import");
		await state.importGateFn?.();
		const { createRootRoute, createRouter } = await import("@tanstack/react-router");
		return {
			createStudioRouterFx: () =>
				Effect.gen(function* () {
					yield* Effect.acquireRelease(
						Effect.sync(() => state.events.push("host")),
						() => Effect.sync(() => state.events.push("dispose-host")),
					);
					yield* Effect.acquireRelease(
						Effect.sync(() => state.events.push("session")),
						() => Effect.sync(() => state.events.push("dispose-session")),
					);
					return createRouter({
						routeTree: createRootRoute(),
					});
				}),
		};
	});

	state.events.length = 0;
	state.importGateFn = undefined;
	vi.stubEnv("VITE_SERAKKI_API_URL", "https://api.serakki.test/api");
	vi.stubEnv("VITE_SERAKKI_MY_URL", "https://my.serakki.test/");
});
afterEach(() => {
	window.dispatchEvent(
		new PageTransitionEvent("pagehide", {
			persisted: false,
		}),
	);
});

it("keeps the Editor module unimported before admission and unmounts Start before disposing its session and host", async () => {
	const response = Effect.runSync(Deferred.make<Response>());
	let requestSignal: AbortSignal | null | undefined;
	vi.stubGlobal(
		"fetch",
		vi.fn<typeof fetch>((_input, init) => {
			requestSignal = init?.signal;
			return Effect.runPromise(Deferred.await(response));
		}),
	);
	const { mountStudioDocumentFx } = await import(
		"../../../web/studio/src/studio-entry/ui/mountStudioDocumentFx"
	);
	const lifetime = Effect.runPromise(mountBrowserDocumentFx(mountStudioDocumentFx()));
	await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
	expect(state.events).toEqual([]);
	Effect.runSync(
		Deferred.succeed(
			response,
			Response.json({
				id: "player",
				email: "player@example.test",
			}),
		),
	);
	await vi.waitFor(() => expect(state.events).toContain("root"));
	window.dispatchEvent(
		new PageTransitionEvent("pagehide", {
			persisted: true,
		}),
	);
	await Promise.resolve();
	expect(state.events).not.toContain("unmount");
	window.dispatchEvent(
		new PageTransitionEvent("pagehide", {
			persisted: false,
		}),
	);
	await lifetime;
	expect(state.events).toEqual([
		"import",
		"host",
		"session",
		"root",
		"unmount",
		"dispose-session",
		"dispose-host",
	]);
	expect(requestSignal?.aborted).toBe(true);
});

it("discards a pending Editor import without installing its late runtime or mounting Start", async () => {
	const imported = Effect.runSync(Deferred.make<void>());
	const release = Effect.runSync(Deferred.make<void>());
	state.importGateFn = async () => {
		Effect.runSync(Deferred.succeed(imported, undefined));
		await Effect.runPromise(Deferred.await(release));
	};
	vi.stubGlobal(
		"fetch",
		vi.fn<typeof fetch>(async () =>
			Response.json({
				id: "player",
				email: "player@example.test",
			}),
		),
	);
	const { mountStudioDocumentFx } = await import(
		"../../../web/studio/src/studio-entry/ui/mountStudioDocumentFx"
	);
	const lifetime = Effect.runPromise(mountBrowserDocumentFx(mountStudioDocumentFx()));
	await Effect.runPromise(Deferred.await(imported));
	window.dispatchEvent(
		new PageTransitionEvent("pagehide", {
			persisted: false,
		}),
	);
	await lifetime;
	Effect.runSync(Deferred.succeed(release, undefined));
	await Promise.resolve();
	await Promise.resolve();
	expect(state.events).toEqual([
		"import",
	]);
});

it("does not download the Editor or mount Start when the session service refuses admission", async () => {
	vi.stubGlobal(
		"fetch",
		vi.fn<typeof fetch>(
			async () =>
				new Response(null, {
					status: 503,
				}),
		),
	);
	const { mountStudioDocumentFx } = await import(
		"../../../web/studio/src/studio-entry/ui/mountStudioDocumentFx"
	);
	const result = await Effect.runPromise(
		mountBrowserDocumentFx(mountStudioDocumentFx()).pipe(Effect.result),
	);
	expect(result._tag).toBe("Failure");
	expect(state.events).toEqual([]);
});
