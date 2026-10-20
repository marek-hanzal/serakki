import { editorMcpContextSetFn } from "~/authoring-mcp/serverfn/editorMcpContextSetFn";
import { editorMcpContextClearFn } from "~/authoring-mcp/serverfn/editorMcpContextClearFn";
vi.mock("~/authoring-mcp/serverfn/editorMcpContextSetFn", () => ({
	editorMcpContextSetFn: vi.fn(),
}));
vi.mock("~/authoring-mcp/serverfn/editorMcpContextClearFn", () => ({
	editorMcpContextClearFn: vi.fn(),
}));
vi.mock("~/authoring-mcp/serverfn/editorMcpOverviewFn", () => ({
	editorMcpOverviewFn: vi.fn(),
}));
vi.mock("~/authoring-mcp/serverfn/editorMcpCommandFn", () => ({
	editorMcpCommandFn: vi.fn(),
}));
import { Effect, Exit, Scope } from "effect";
import { expect, it, vi } from "vitest";
import { createHttpEditorMcpFx } from "~/authoring-mcp/fx/createHttpEditorMcpFx";
import { BackendConnection } from "~/backend-connection/service/BackendConnection";
import type { BackendEventSchema } from "~/application-backend/schema/BackendEventSchema";

it("late set response cannot restore a cleared or subsequently opened project on reconnect", async () => {
	const scope = Effect.runSync(Scope.make());
	const listeners = new Set<(event: BackendEventSchema.Type) => void>();
	let releaseFirstFn: (() => void) | undefined;
	const projects: string[] = [];
	const fetchFn = vi.fn<typeof fetch>(() =>
		Promise.reject(new Error("Unexpected request outside the mocked native functions.")),
	);
	vi.mocked(editorMcpContextSetFn).mockImplementation(async ({ data }) => {
		projects.push(data.projectId);
		if (projects.length === 1)
			await new Promise<void>((resolveFn) => {
				releaseFirstFn = resolveFn;
			});
		return null;
	});
	vi.mocked(editorMcpContextClearFn).mockResolvedValue(null);
	try {
		const mcp = await Effect.runPromise(
			createHttpEditorMcpFx({
				readyFx: Effect.void,
				fetchFn,
				subscribeFn: (listenerFn) => {
					listeners.add(listenerFn);
					return () => listeners.delete(listenerFn);
				},
			}).pipe(
				Effect.provideService(BackendConnection, {
					baseUrl: "https://data.serakki.test/api",
					clientId: crypto.randomUUID(),
					fetchFn,
					readyFx: Effect.void,
					subscribeSessionReplacedFn: () => () => {},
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
