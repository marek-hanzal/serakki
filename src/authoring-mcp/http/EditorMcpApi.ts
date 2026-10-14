import { zValidator } from "@hono/zod-validator";
import { Effect } from "effect";
import { Hono } from "hono";
import { match } from "ts-pattern";
import { z } from "zod";
import type { BackendClient } from "~/application-backend/service/BackendClients";
import type { EditorMcpRequestBridge } from "~/authoring-mcp/fx/createEditorMcpRequestBridgeFx";
import type { ServerOwnership } from "~/authoring-mcp/http/createEditorMcpOwnershipFx";
import { EditorMcpConfigurationSchema } from "~/authoring-mcp/schema/EditorMcpConfigurationSchema";
import { EditorMcpCommandSchema } from "~/authoring-mcp/schema/EditorMcpCommandSchema";
import { EditorMcpResultSchema } from "~/authoring-mcp/schema/EditorMcpResultSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";

export namespace EditorMcpApi {
	export interface Backend {
		readonly ownership: ServerOwnership;
		readonly bridge: EditorMcpRequestBridge;
		readonly setContextFn: (client: BackendClient, projectId: string) => void;
		readonly clearContextFn: (client: BackendClient, projectId: string) => void;
	}
	export interface Env {
		readonly Variables: {
			readonly runPromiseFn: <A, E>(operation: Effect.Effect<A, E, never>) => Promise<A>;
			readonly mcpBackend: Backend;
			readonly backendClient: BackendClient;
			readonly isClientActiveFn: () => boolean;
		};
	}
}

/** Board requests leave through SSE; their result returns through an ordinary correlated POST. */
export const EditorMcpApi = new Hono<EditorMcpApi.Env>()
	.get("/overview", async (c) =>
		c.json(await c.get("runPromiseFn")(c.get("mcpBackend").ownership.readOverviewFx)),
	)
	.post("/configure", zValidator("json", EditorMcpConfigurationSchema), async (c) =>
		c.json(
			await c.get("runPromiseFn")(
				c.get("mcpBackend").ownership.configureFx(c.req.valid("json")),
			),
		),
	)
	.post("/command", zValidator("json", EditorMcpCommandSchema), async (c) => {
		const owner = c.get("mcpBackend").ownership;
		const operation = match(c.req.valid("json"))
			.with("start-local", () => owner.startLocalFx)
			.with("stop-local", () => owner.stopLocalFx)
			.with("start-remote", () => owner.startRemoteFx)
			.with("stop-remote", () => owner.stopRemoteFx)
			.with("reset-remote-auth", () => owner.resetRemoteAuthFx)
			.exhaustive();
		return c.json(await c.get("runPromiseFn")(operation));
	})
	.post(
		"/context/set",
		zValidator(
			"json",
			z
				.object({
					projectId: IdSchema,
				})
				.strict(),
		),
		async (c) => {
			const accepted = await c.get("runPromiseFn")(
				Effect.sync(() => {
					if (!c.get("isClientActiveFn")()) return false;
					c.get("mcpBackend").setContextFn(
						c.get("backendClient"),
						c.req.valid("json").projectId,
					);
					return true;
				}),
			);
			if (!accepted)
				return c.json(
					{
						error: "The backend connection changed. Reread current state before retrying.",
					},
					409,
				);
			return c.json(null);
		},
	)
	.post(
		"/context/clear",
		zValidator(
			"json",
			z
				.object({
					projectId: IdSchema,
				})
				.strict(),
		),
		async (c) => {
			await c.get("runPromiseFn")(
				Effect.sync(() =>
					c
						.get("mcpBackend")
						.clearContextFn(c.get("backendClient"), c.req.valid("json").projectId),
				),
			);
			return c.json(null);
		},
	)
	.post(
		"/result",
		zValidator(
			"json",
			z
				.object({
					id: IdSchema,
					result: EditorMcpResultSchema.optional(),
				})
				.strict(),
		),
		async (c) => {
			await c.get("runPromiseFn")(
				Effect.sync(() =>
					c
						.get("mcpBackend")
						.bridge.respondFn(c.get("backendClient"), c.req.valid("json")),
				),
			);
			return c.json(null);
		},
	);
export type EditorMcpApi = typeof EditorMcpApi;
