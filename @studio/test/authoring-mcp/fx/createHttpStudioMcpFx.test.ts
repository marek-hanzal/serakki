import { studioMcpContextSetFn } from "~studio/authoring-mcp/serverfn/studioMcpContextSetFn";
import { studioMcpContextClearFn } from "~studio/authoring-mcp/serverfn/studioMcpContextClearFn";
vi.mock("~studio/authoring-mcp/serverfn/studioMcpContextSetFn", () => ({
	studioMcpContextSetFn: vi.fn(),
}));
vi.mock("~studio/authoring-mcp/serverfn/studioMcpContextClearFn", () => ({
	studioMcpContextClearFn: vi.fn(),
}));
vi.mock("~studio/authoring-mcp/serverfn/studioMcpOverviewFn", () => ({
	studioMcpOverviewFn: vi.fn(),
}));
vi.mock("~studio/authoring-mcp/serverfn/studioMcpCommandFn", () => ({
	studioMcpCommandFn: vi.fn(),
}));
import { IdleBackendEvents } from "~test/support/IdleBackendEvents";
import { Effect, Exit, Scope } from "effect";
import { expect, it, vi } from "vitest";
import { createHttpStudioMcpFx } from "~studio/authoring-mcp/fx/createHttpStudioMcpFx";
import { BackendConnection } from "~studio/backend-connection/service/BackendConnection";
import type { BackendEventSchema } from "~studio/application-backend/schema/BackendEventSchema";

it("late set response cannot restore a cleared or subsequently opened project on reconnect", async () => {
	const scope = Effect.runSync(Scope.make());
	const listeners = new Set<(event: BackendEventSchema.Type) => void>();
	let releaseFirstFn: (() => void) | undefined;
	const projects: string[] = [];
	const fetchFn = vi.fn<typeof fetch>(() =>
		Promise.reject(new Error("Unexpected request outside the mocked native functions.")),
	);
	vi.mocked(studioMcpContextSetFn).mockImplementation(async ({ data }) => {
		projects.push(data.projectId);
		if (projects.length === 1)
			await new Promise<void>((resolveFn) => {
				releaseFirstFn = resolveFn;
			});
		return null;
	});
	vi.mocked(studioMcpContextClearFn).mockResolvedValue(null);
	try {
		const mcp = await Effect.runPromise(
			createHttpStudioMcpFx({
				readyFx: Effect.void,
				fetchFn,
				subscribeFn: (listenerFn) => {
					listeners.add(listenerFn);
					return () => listeners.delete(listenerFn);
				},
			}).pipe(
				Effect.provideService(BackendConnection, {
					baseUrl: "https://data.serakki.test/api",
					fetchFn,
					readyFx: Effect.void,
					subscribeSessionReplacedFn: () => () => {},
					localEvents: IdleBackendEvents,
				}),
				Scope.provide(scope),
			),
		);
		const a = Effect.runPromise(mcp.setProjectContextFx("A"));
		await vi.waitFor(() =>
			expect(projects).toEqual([
				"A",
			]),
		);
		const clear = Effect.runPromise(mcp.clearProjectContextFx("A"));
		const b = Effect.runPromise(mcp.setProjectContextFx("B"));
		releaseFirstFn?.();
		await Promise.all([
			a,
			clear,
			b,
		]);
		for (const listenerFn of listeners)
			listenerFn({
				type: "reconnected",
			});
		await vi.waitFor(() =>
			expect(projects).toEqual([
				"A",
				"B",
				"B",
			]),
		);
		await Effect.runPromise(mcp.clearProjectContextFx("B"));
		for (const listenerFn of listeners)
			listenerFn({
				type: "reconnected",
			});
		await Promise.resolve();
		expect(projects).toEqual([
			"A",
			"B",
			"B",
		]);
	} finally {
		releaseFirstFn?.();
		await Effect.runPromise(Scope.close(scope, Exit.void));
	}
});
