import { localApplicationMiddleware } from "~/application-backend/middleware/applicationRequestMiddleware";
import { EditorMcpBackend } from "~/authoring-mcp/service/EditorMcpBackend";
import { Effect } from "effect";
import { match } from "ts-pattern";
import { z } from "zod";
import { EditorMcpConfigurationSchema } from "~/authoring-mcp/schema/EditorMcpConfigurationSchema";
import { EditorMcpCommandSchema } from "~/authoring-mcp/schema/EditorMcpCommandSchema";
import { EditorMcpResultSchema } from "~/authoring-mcp/schema/EditorMcpResultSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { createServerFn } from "@tanstack/react-start";
import { BackendRequest } from "~/application-backend/service/ApplicationBackend";
import { runLocalBackendFn } from "~/application-backend/server/runLocalBackendFn";
/** The current event owner is the only caller allowed to change MCP context or settle renderer replies. */
const mcpRequestClientFx = Effect.gen(function* () {
	const backendRequest = yield* BackendRequest;
	const client = backendRequest.client;
	if (client === undefined)
		return yield* Effect.fail(new Error("The local event channel is disconnected."));
	return {
		backendRequest,
		client,
		mcpBackend: yield* EditorMcpBackend,
	};
});

const McpProjectContextSchema = z.strictObject({
	projectId: IdSchema,
});

export const editorMcpOverviewFn = createServerFn({
	method: "POST",
})
	.middleware([
		localApplicationMiddleware,
	])
	.handler(({ context }) =>
		runLocalBackendFn(
			context.localRequest,
			Effect.gen(function* () {
				const mcpBackend = yield* EditorMcpBackend;
				return yield* mcpBackend.ownership.readOverviewFx;
			}),
			{
				events: true,
				settle: false,
			},
		),
	);
export const editorMcpConfigureFn = createServerFn({
	method: "POST",
})
	.validator(EditorMcpConfigurationSchema)
	.middleware([
		localApplicationMiddleware,
	])
	.handler(({ data, context }) =>
		runLocalBackendFn(
			context.localRequest,
			Effect.gen(function* () {
				const mcpBackend = yield* EditorMcpBackend;
				return yield* mcpBackend.ownership.configureFx(data);
			}),
			{
				events: true,
				settle: true,
			},
		),
	);
export const editorMcpCommandFn = createServerFn({
	method: "POST",
})
	.validator(EditorMcpCommandSchema)
	.middleware([
		localApplicationMiddleware,
	])
	.handler(({ data, context }) =>
		runLocalBackendFn(
			context.localRequest,
			Effect.gen(function* () {
				const mcpBackend = yield* EditorMcpBackend;
				const owner = mcpBackend.ownership;
				const operation = match(data)
					.with("start-local", () => owner.startLocalFx)
					.with("stop-local", () => owner.stopLocalFx)
					.with("start-remote", () => owner.startRemoteFx)
					.with("stop-remote", () => owner.stopRemoteFx)
					.with("reset-remote-auth", () => owner.resetRemoteAuthFx)
					.exhaustive();
				return yield* operation;
			}),
			{
				events: true,
				settle: true,
			},
		),
	);
export const editorMcpContextSetFn = createServerFn({
	method: "POST",
})
	.validator(McpProjectContextSchema)
	.middleware([
		localApplicationMiddleware,
	])
	.handler(({ data, context }) =>
		runLocalBackendFn(
			context.localRequest,
			Effect.gen(function* () {
				const { backendRequest, client, mcpBackend } = yield* mcpRequestClientFx;
				const accepted = yield* Effect.sync(() => {
					if (!backendRequest.isClientActiveFn()) return false;
					mcpBackend.setContextFn(client, data.projectId);
					return true;
				});
				if (!accepted)
					return {
						error: "The backend connection changed. Reread current state before retrying.",
					};
				return null;
			}),
			{
				events: true,
				settle: true,
			},
		),
	);
export const editorMcpContextClearFn = createServerFn({
	method: "POST",
})
	.validator(McpProjectContextSchema)
	.middleware([
		localApplicationMiddleware,
	])
	.handler(({ data, context }) =>
		runLocalBackendFn(
			context.localRequest,
			Effect.gen(function* () {
				const { client, mcpBackend } = yield* mcpRequestClientFx;
				yield* Effect.sync(() => mcpBackend.clearContextFn(client, data.projectId));
				return null;
			}),
			{
				events: true,
				settle: true,
			},
		),
	);
export const editorMcpResultFn = createServerFn({
	method: "POST",
})
	.validator(
		z
			.object({
				id: IdSchema,
				result: EditorMcpResultSchema.optional(),
			})
			.strict(),
	)
	.middleware([
		localApplicationMiddleware,
	])
	.handler(({ data, context }) =>
		runLocalBackendFn(
			context.localRequest,
			Effect.gen(function* () {
				const { client, mcpBackend } = yield* mcpRequestClientFx;
				yield* Effect.sync(() => mcpBackend.bridge.respondFn(client, data));
				return null;
			}),
			{
				events: true,
				settle: true,
			},
		),
	);
