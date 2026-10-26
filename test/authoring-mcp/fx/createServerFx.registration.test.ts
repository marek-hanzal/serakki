import { McpServer } from "@modelcontextprotocol/server";
import { Cause, Effect, Exit } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import { createServerFx } from "~/authoring-mcp/fx/createServerFx";
import {
	cleanupMcpHarnesses,
	createProjectRepository,
} from "~test/authoring-mcp/http/support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it.each([
	[
		"board_command",
		"item_line_order",
		"audio_collection",
		16,
	],
	[
		"audio_collection",
		"delete_item",
		"template_collection",
		26,
	],
	[
		"template_collection",
		"delete_template",
		"project",
		36,
	],
	[
		"project",
		"artwork_atlas",
		"note_collection",
		45,
	],
	[
		"note_collection",
		"delete_note",
		"item_read",
		50,
	],
	[
		"item_read",
		"item_line_json",
		"graph_schema_json",
		55,
	],
	[
		"graph_schema_json",
		"graph_operations_json",
		undefined,
		65,
	],
] as const)(
	"settles the admitted synchronous registration segment before cancellation at %s",
	async (abortAt, last, next, count) => {
		const repository = await createProjectRepository();
		const abort = new AbortController();
		const registered: string[] = [];
		let requestExit: Exit.Exit<unknown, unknown> | undefined;
		const servers = new Set<McpServer>();
		const registerToolFn = McpServer.prototype.registerTool;
		const registration = vi
			.spyOn(McpServer.prototype, "registerTool")
			.mockImplementation(function (this: McpServer, name, config, callback) {
				servers.add(this);
				const result = registerToolFn.call(this, name, config, callback);
				registered.push(name);
				if (name === abortAt) abort.abort();
				return result;
			});
		try {
			const factory = await Effect.runPromise(
				createServerFx({
					repository,
					notifyProjectChangedFn: () => undefined,
					readProjectContextFn: () => undefined,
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
				}),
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
			expect(registered).toHaveLength(count);
			expect(registered.at(-1)).toBe(last);
			if (next !== undefined) expect(registered).not.toContain(next);
		} finally {
			registration.mockRestore();
			for (const server of servers) await server.close();
		}
	},
);
