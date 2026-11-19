import { TestEngineImageLayer } from "~test/support/layer/TestEngineImageLayer";
import { McpServer } from "@modelcontextprotocol/server";
import { Cause, Effect, Exit } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import { createServerFx } from "~studio/authoring-mcp/fx/createServerFx";
import {
	cleanupMcpHarnesses,
	createProjectRepository,
} from "~test/authoring-mcp/http/support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it("honors request cancellation admitted during tool registration", async () => {
	const repository = await createProjectRepository();
	const abort = new AbortController();
	let requestExit: Exit.Exit<unknown, unknown> | undefined;
	const servers = new Set<McpServer>();
	const registerToolFn = McpServer.prototype.registerTool;
	const registration = vi.spyOn(McpServer.prototype, "registerTool").mockImplementation(function (
		this: McpServer,
		name,
		config,
		callback,
	) {
		servers.add(this);
		const result = registerToolFn.call(this, name, config, callback);
		abort.abort();
		return result;
	});
	try {
		const factory = await Effect.runPromise(
			createServerFx({
				repository,
				notifyProjectChangedFn: () => undefined,
				readProjectContextFn: () => undefined,
				readProjectContextEpochFn: () => 0,
				registerBuildEvidenceFx: () => Effect.void,
				readPreviewFx: () => Effect.die("Unexpected artwork read."),
				readAtlasFx: () => Effect.die("Unexpected artwork read."),
				storeBoardScreenshotFn: () => {
					throw new Error("Unexpected screenshot publication.");
				},
				readPreviewOriginFn: () => undefined,
				boardCommandFx: () => Effect.die("Unexpected Board command."),
				// The listener runner has installed its abort listener before acquisition runs.
				runPromiseFn: (effect, options) =>
					Effect.runPromise(
						Effect.yieldNow.pipe(
							Effect.andThen(effect),
							Effect.onExit((exit) =>
								Effect.sync(() => {
									requestExit = exit;
								}),
							),
						),
						options,
					),
			}).pipe(Effect.provide(TestEngineImageLayer)),
		);
		await expect(
			factory.create({
				requestInfo: new Request("http://127.0.0.1/api/mcp", {
					signal: abort.signal,
				}),
			}),
		).rejects.toBeDefined();
		expect(
			requestExit !== undefined &&
				Exit.isFailure(requestExit) &&
				Cause.hasInterrupts(requestExit.cause),
		).toBe(true);
	} finally {
		registration.mockRestore();
		for (const server of servers) await server.close();
	}
});
