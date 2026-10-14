import { Effect, Queue, type FileSystem, type Path } from "effect";
import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import type { BackendClients } from "~/application-backend/service/BackendClients";
import { EditorMcpApi } from "~/authoring-mcp/http/EditorMcpApi";
import { GameApi, type GameApiEnvironment } from "~/game-catalog/http/GameApi";
import { SaveApi, type SaveApiEnvironment } from "~/game-persistence/http/SaveApi";
import { ProjectApi } from "~/project-authoring/http/ProjectApi";
import {
	PreferenceApi,
	type PreferenceApiEnvironment,
} from "~/application-backend/http/PreferenceApi";
import {
	DiagnosticsApi,
	type DiagnosticsApiEnvironment,
} from "~/application-backend/http/DiagnosticsApi";
import { ResourceApi, type ResourceApiEnvironment } from "~/resource-delivery/http/ResourceApi";

interface Environment {
	readonly Variables: GameApiEnvironment["Variables"] &
		SaveApiEnvironment["Variables"] &
		ResourceApiEnvironment["Variables"] &
		ProjectApi.Env["Variables"] &
		EditorMcpApi.Env["Variables"] &
		PreferenceApiEnvironment["Variables"] &
		DiagnosticsApiEnvironment["Variables"];
}

/** TSS owns the listener; this dispatcher borrows its one process-owned backend. */
export const createApplicationApiFx = Effect.fn("createApplicationApiFx")(function* ({
	clients,
	games,
	saves,
	editorProjects,
	projectBackend,
	mcpBackend,
	releaseClientFn,
	runPromiseFn,
	preferences,
	diagnosticsBackend,
	mcpFetchFn,
}: {
	readonly mcpFetchFn: (request: Request) => Response | Promise<Response>;
	readonly clients: BackendClients;
	readonly runPromiseFn: <A, E>(
		operation: Effect.Effect<A, E, FileSystem.FileSystem | Path.Path>,
	) => Promise<A>;
	readonly preferences: Omit<PreferenceApiEnvironment["Variables"], "runPromiseFn">;
	readonly diagnosticsBackend: Omit<DiagnosticsApiEnvironment["Variables"], "runPromiseFn">;
	readonly games: GameApiEnvironment["Variables"]["games"];
	readonly saves: SaveApiEnvironment["Variables"]["saves"];
	readonly editorProjects: GameApiEnvironment["Variables"]["editorProjects"];
	readonly projectBackend: ProjectApi.Backend;
	readonly mcpBackend: EditorMcpApi.Backend;
	readonly releaseClientFn: (clientId: string) => Promise<void>;
}) {
	const api = new Hono<Environment>();
	for (const path of [
		"/api/mcp",
		"/api/mcp/status",
		"/api/artworks/:id/preview",
		"/api/artworks/atlas",
		"/api/board/screenshots/:image{[A-Za-z0-9_-]{32}\\.png}",
		"/api/oauth/*",
		"/.well-known/*",
	])
		api.all(path, (c) => mcpFetchFn(c.req.raw));
	api.onError((error, c) =>
		error instanceof HTTPException
			? error.getResponse()
			: c.json(
					{
						error: error.message,
					},
					500,
				),
	);
	const replacedFn = () =>
		new HTTPException(410, {
			res: Response.json(
				{
					error: "This application session was replaced.",
				},
				{
					status: 410,
				},
			),
		});
	const releaseFx = (id: string) =>
		Effect.tryPromise({
			try: () => releaseClientFn(id),
			catch: (cause) => cause,
		});
	api.post("/api/client/open", async (c) => {
		const id = z.uuid().safeParse(c.req.header("x-serakki-client"));
		if (!id.success) return c.text("Invalid client identity", 400);
		const opened = await runPromiseFn(clients.openFx(id.data, releaseFx, c.req.raw.signal));
		if (!opened)
			return new Response(null, {
				status: 499,
			});
		return c.json(null);
	});
	api.use("/api/*", async (c, next) => {
		c.set("runPromiseFn", runPromiseFn);
		c.set("appearancePreferences", preferences.appearancePreferences);
		c.set("cheatPreferences", preferences.cheatPreferences);
		c.set("soundPreferences", preferences.soundPreferences);
		c.set("launcherPreferences", preferences.launcherPreferences);
		c.set("diagnostics", diagnosticsBackend.diagnostics);
		c.set("writeIncidentFx", diagnosticsBackend.writeIncidentFx);
		c.set("games", games);
		c.set("saves", saves);
		c.set("editorProjects", editorProjects);
		c.set("projectBackend", projectBackend);
		c.set("mcpBackend", mcpBackend);
		if (
			c.req.path === "/api/events" ||
			c.req.path === "/api/client/close" ||
			c.req.path.startsWith("/api/media/")
		)
			return next();
		const id = c.req.header("x-serakki-client");
		const generation = c.req.header("x-serakki-generation");
		if (id !== undefined && !clients.isActiveFn(id)) throw replacedFn();
		const client =
			id === undefined || generation === undefined
				? undefined
				: clients.readFn(id, generation);
		if (client === undefined)
			throw new HTTPException(409, {
				message: "The backend connection changed. Reread current state before retrying.",
			});
		c.set("clientId", client.id);
		c.set("clientGeneration", client.generation);
		c.set("backendClient", client);
		c.set(
			"isClientActiveFn",
			() => clients.isActiveFn(client.id) && clients.readFn(client.id) === client,
		);
		const runClientPromiseFn = async <A, E>(
			operation: Effect.Effect<A, E, FileSystem.FileSystem | Path.Path>,
		) => {
			const result = await runPromiseFn(clients.withActiveFx(client, operation));
			if (result.type === "replaced") throw replacedFn();
			if (result.type === "reconnected")
				throw new HTTPException(409, {
					message:
						"The backend connection changed. Reread current state before retrying.",
				});
			return result.value;
		};
		c.set("runPromiseFn", runClientPromiseFn);
		c.set("projectBackend", {
			...projectBackend,
			runPromiseFn: runClientPromiseFn,
		});
		return next();
	});
	api.get("/api/events", (c) => {
		const id = z.uuid().safeParse(c.req.header("x-serakki-client"));
		if (!id.success) return c.text("Invalid client identity", 400);
		if (!clients.isActiveFn(id.data)) throw replacedFn();
		const client = clients.connectFn(id.data);
		return streamSSE(
			c,
			async (stream) => {
				stream.onAbort(() => clients.disconnectFn(client));
				try {
					await stream.writeSSE({
						data: JSON.stringify({
							type: "connected",
							generation: client.generation,
						}),
					});
					while (!stream.aborted) {
						const event = await runPromiseFn(Queue.take(client.events));
						await stream.writeSSE({
							data: JSON.stringify(event),
						});
						if (event.type === "session-replaced") break;
					}
				} finally {
					clients.disconnectFn(client);
				}
			},
			async () => {},
		);
	});
	api.post("/api/client/close", async (c) => {
		const id = z.uuid().safeParse(c.req.header("x-serakki-client"));
		if (!id.success) return c.text("Invalid client identity", 400);
		await runPromiseFn(
			clients.closeActiveFx(id.data, c.req.header("x-serakki-generation"), releaseFx),
		);
		return c.json(null);
	});
	api.route("/api/projects", ProjectApi);
	api.route("/api", GameApi);
	api.route("/api", SaveApi);
	api.route("/api", ResourceApi);
	api.route("/api/editor-mcp", EditorMcpApi);
	api.route("/api", PreferenceApi);
	api.route("/api", DiagnosticsApi);
	return api;
});
