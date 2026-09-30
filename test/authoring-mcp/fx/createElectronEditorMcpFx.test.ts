import { Effect } from "effect";
import { describe, expect, it, vi } from "vitest";
import type { EditorMcpOverviewSchema } from "~/authoring-mcp/schema/EditorMcpOverviewSchema";
import { createElectronEditorMcpFx } from "~/authoring-mcp/fx/createElectronEditorMcpFx";

const overview: EditorMcpOverviewSchema.Type = {
	port: 32310,
	remotePassword: "test-password",
	local: {
		type: "inactive",
	},
	remote: {
		type: "inactive",
	},
};

const createApi = () => ({
	readOverviewFn: vi.fn(async () => overview),
	configureFn: vi.fn(async () => overview),
	commandFn: vi.fn(async () => ({
		overview,
	})),
	setProjectContextFn: vi.fn(async () => undefined),
	clearProjectContextFn: vi.fn(async () => undefined),
	onOverviewChangedFn: vi.fn(
		(_listenerFn: (value: EditorMcpOverviewSchema.Type) => void) => () => undefined,
	),
});

describe("createElectronEditorMcpFx", () => {
	it("admits native responses only at execution and rejects malformed overview payloads", async () => {
		const api = createApi();
		api.readOverviewFn.mockResolvedValue({
			...overview,
			port: 0,
		});
		const readApiFn = vi.fn(() => api);
		const service = await Effect.runPromise(createElectronEditorMcpFx(readApiFn));
		expect(readApiFn).not.toHaveBeenCalled();
		const result = await Effect.runPromise(Effect.exit(service.readOverviewFx));
		expect(result._tag).toBe("Failure");
		expect(api.readOverviewFn).toHaveBeenCalledOnce();
	});

	it("drops malformed overview events and releases its exact native subscription with Scope", async () => {
		const api = createApi();
		const unsubscribeFn = vi.fn();
		api.onOverviewChangedFn.mockImplementation((listenerFn) => {
			listenerFn({
				...overview,
				port: 0,
			});
			listenerFn(overview);
			return unsubscribeFn;
		});
		const listenerFn = vi.fn();
		const service = await Effect.runPromise(createElectronEditorMcpFx(() => api));
		await Effect.runPromise(Effect.scoped(service.subscribeOverviewFx(listenerFn)));
		expect(listenerFn).toHaveBeenCalledExactlyOnceWith(overview);
		expect(unsubscribeFn).toHaveBeenCalledOnce();
	});

	it("preserves native command failure identity at the semantic capability boundary", async () => {
		const api = createApi();
		const failure = new Error("The MCP port is occupied.");
		api.commandFn.mockRejectedValue(failure);
		const service = await Effect.runPromise(createElectronEditorMcpFx(() => api));
		const result = await Effect.runPromise(
			Effect.result(service.executeCommandFx("start-local")),
		);
		expect(result._tag).toBe("Failure");
		if (result._tag === "Failure") expect(result.failure).toBe(failure);
	});
});
