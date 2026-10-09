import type { ProjectRefreshResultSchema } from "~/authoring-mcp/schema/ProjectRefreshResultSchema";
import type { createMcpDiagnosticHandlerFx } from "./createMcpDiagnosticHandlerFx";
import { Effect, Exit, Semaphore } from "effect";
import type { IncomingMessage, ServerResponse } from "node:http";

import type { EditorMcpCommandResultSchema } from "~/authoring-mcp/schema/EditorMcpCommandResultSchema";
import type { EditorMcpConfigurationSchema } from "~/authoring-mcp/schema/EditorMcpConfigurationSchema";
import type { EditorMcpOverviewSchema } from "~/authoring-mcp/schema/EditorMcpOverviewSchema";
import type { EditorMcpRemoteStatusSchema } from "~/authoring-mcp/schema/EditorMcpRemoteStatusSchema";
import type { EditorMcpStatus } from "~/authoring-mcp/schema/EditorMcpStatusSchema";
import type { EditorProjectServiceOwnership } from "~/project-authoring/service/EditorProjectServiceOwnership";
import type { BoardCommandSchema } from "~/authoring-mcp/schema/BoardCommandSchema";
import type { BoardCommandBatchResultSchema } from "~/editor-board/schema/BoardCommandBatchResultSchema";
import { createRemoteHandlerFx } from "../auth/createRemoteHandlerFx";
import type { McpStorage } from "../storage/McpStorage";
import type { McpTunnel, McpTunnelSession } from "../tunnel/McpTunnel";
import { checkRemoteEndpointFx } from "./checkRemoteEndpointFx";
import { createMcpHttpHandlerFx } from "./createMcpHttpHandlerFx";

export interface ServerOwnership {
	readonly handleRequestFn: (request: IncomingMessage, response: ServerResponse) => boolean;
	readonly readLocalStatusFn: () => EditorMcpStatus;
	readonly readOverviewFx: Effect.Effect<EditorMcpOverviewSchema.Type, unknown, never>;
	readonly publishOverviewFx: Effect.Effect<void, unknown, never>;
	readonly configureFx: (
		configuration: EditorMcpConfigurationSchema.Type,
	) => Effect.Effect<EditorMcpOverviewSchema.Type, unknown, never>;
	readonly startLocalFx: Effect.Effect<EditorMcpCommandResultSchema.Type, unknown, never>;
	readonly stopLocalFx: Effect.Effect<EditorMcpCommandResultSchema.Type, unknown, never>;
	readonly startRemoteFx: Effect.Effect<EditorMcpCommandResultSchema.Type, unknown, never>;
	readonly stopRemoteFx: Effect.Effect<EditorMcpCommandResultSchema.Type, unknown, never>;
	readonly resetRemoteAuthFx: Effect.Effect<EditorMcpCommandResultSchema.Type, unknown, never>;
	readonly readProjectContextFn: () => string | undefined;
	readonly setProjectContextFn: (projectId: string) => void;
	readonly clearProjectContextFn: (projectId: string) => void;
	readonly resetProjectContextFn: () => void;
	readonly closeFx: Effect.Effect<void, unknown, never>;
	readonly closeSyncFn: () => void;
}

export namespace createEditorMcpOwnershipFx {
	export interface Props {
		readonly port: number;
		readonly checkRemoteFx?: (origin: URL) => Effect.Effect<void, unknown, never>;
		readonly writeMcpLogFx?: (
			record: createMcpDiagnosticHandlerFx.Record,
		) => Effect.Effect<void, unknown, never>;
		readonly editor: EditorProjectServiceOwnership;
		readonly refreshProjectFx?: (
			projectId: string,
		) => Effect.Effect<ProjectRefreshResultSchema.Type, unknown, never>;
		readonly boardCommandFx: (
			projectId: string,
			commands: BoardCommandSchema.Type["commands"],
		) => Effect.Effect<BoardCommandBatchResultSchema.Type, unknown, never>;
		readonly notifyOverviewChangedFn: (overview: EditorMcpOverviewSchema.Type) => void;
		readonly notifyProjectChangedFn: (projectId: string) => void;
		readonly storage: McpStorage;
		readonly runPromiseFn: <Value, Error>(
			effect: Effect.Effect<Value, Error, never>,
			options?: {
				readonly signal: AbortSignal;
			},
		) => Promise<Value>;
		readonly tunnel: McpTunnel;
	}
}

/** Owns MCP access and its optional ngrok tunnel on the application's HTTP listener. */
export const createEditorMcpOwnershipFx = Effect.fn("createEditorMcpOwnershipFx")(function* ({
	port,
	checkRemoteFx = checkRemoteEndpointFx,
	writeMcpLogFx,
	editor,
	boardCommandFx,
	refreshProjectFx,
	notifyOverviewChangedFn,
	notifyProjectChangedFn,
	storage,
	runPromiseFn,
	tunnel,
}: createEditorMcpOwnershipFx.Props) {
	let localEnabled = false;
	let localStatus: EditorMcpStatus =
		editor.type === "ready"
			? {
					type: "inactive",
				}
			: {
					type: "unavailable",
					message: editor.message,
				};
	let remoteStatus: EditorMcpRemoteStatusSchema.Type = {
		type: "inactive",
	};
	let tunnelSession: McpTunnelSession | undefined;
	let projectContext: string | undefined;
	const commandLock = yield* Semaphore.make(1);
	const mcpHttp = yield* createMcpHttpHandlerFx({
		writeMcpLogFx,
		editor,
		boardCommandFx,
		refreshProjectFx,
		notifyProjectChangedFn,
		readProjectContextFn: () => projectContext,
		runPromiseFn,
	});
	const localOAuthHandler = yield* createRemoteHandlerFx({
		storage,
		mcpHandlerFn: (request, response) => {
			const handler = mcpHttp.readMcpHandlerFn();
			if (handler === undefined) response.writeHead(404).end();
			else handler(request, response);
		},
		artworkImageHandlerFn: (request, response) => {
			const handler = mcpHttp.readArtworkImageHandlerFn();
			if (handler === undefined) response.writeHead(404).end();
			else handler(request, response);
		},
		boardScreenshotHandlerFn: (request, response) => {
			const handler = mcpHttp.readBoardScreenshotHandlerFn();
			if (handler === undefined) response.writeHead(404).end();
			else handler(request, response);
		},
		origin: new URL(`http://127.0.0.1:${port}`),
		runPromiseFn,
	});
	mcpHttp.setOAuthHandlerFn(localOAuthHandler);

	const readOverviewFx = Effect.gen(function* () {
		const [ngrok, remotePassword] = yield* Effect.all([
			storage.readNgrokFx,
			storage.ensureSecretFx,
		]);
		return {
			port,
			ngrokDomain: ngrok?.domain,
			remotePassword,
			local: localStatus,
			remote: remoteStatus,
		} satisfies EditorMcpOverviewSchema.Type;
	});
	const publishOverviewFx = readOverviewFx.pipe(
		Effect.tap((overview) => Effect.sync(() => notifyOverviewChangedFn(overview))),
		Effect.asVoid,
	);
	const configureFx = (configuration: EditorMcpConfigurationSchema.Type) =>
		commandLock.withPermits(1)(
			Effect.gen(function* () {
				if (remoteStatus.type === "ready" || remoteStatus.type === "starting")
					return yield* Effect.fail(
						new Error("Stop Remote MCP before changing the ngrok configuration."),
					);
				yield* storage.writeNgrokFx({
					authtoken: configuration.authtoken,
					domain: configuration.domain,
				});
				const overview = yield* readOverviewFx;
				yield* Effect.sync(() => notifyOverviewChangedFn(overview));
				return overview;
			}),
		);
	const closeHandlerFx = mcpHttp.closeFx;
	const ensureHandlerFx = mcpHttp.ensureStartedFx;
	const finishTunnelFx = (session: McpTunnelSession, cause?: unknown) =>
		commandLock.withPermits(1)(
			Effect.gen(function* () {
				if (tunnelSession !== session) return;
				tunnelSession = undefined;
				mcpHttp.setRemoteHandlerFn(undefined);
				yield* session.closeFx.pipe(Effect.ignore);
				remoteStatus = {
					type: "unavailable",
					message:
						cause === undefined
							? "The Remote MCP tunnel stopped unexpectedly."
							: `The Remote MCP tunnel stopped: ${cause instanceof Error ? cause.message : String(cause)}`,
				};
				yield* publishOverviewFx;
			}),
		);
	const startLocalFx = commandLock.withPermits(1)(
		Effect.gen(function* () {
			if (localEnabled && localStatus.type === "ready")
				return {
					overview: yield* readOverviewFx,
				};
			const result = yield* Effect.exit(ensureHandlerFx);
			if (Exit.isFailure(result)) {
				localStatus = {
					type: "unavailable",
					message: `The local MCP handler is unavailable: ${String(result.cause)}`,
				};
			} else {
				localEnabled = true;
				mcpHttp.setLocalEnabledFn(true);
				localStatus = {
					type: "ready",
				};
			}
			const overview = yield* readOverviewFx;
			yield* Effect.sync(() => notifyOverviewChangedFn(overview));
			return {
				overview,
			};
		}),
	);
	const stopLocalFx = commandLock.withPermits(1)(
		Effect.gen(function* () {
			localEnabled = false;
			mcpHttp.setLocalEnabledFn(false);
			localStatus =
				editor.type === "ready"
					? {
							type: "inactive",
						}
					: {
							type: "unavailable",
							message: editor.message,
						};
			const overview = yield* readOverviewFx;
			yield* Effect.sync(() => notifyOverviewChangedFn(overview));
			return {
				overview,
			};
		}),
	);
	const stopRemoteUnlockedFx = Effect.gen(function* () {
		mcpHttp.setRemoteHandlerFn(undefined);
		const session = tunnelSession;
		tunnelSession = undefined;
		if (session !== undefined) yield* session.closeFx.pipe(Effect.ignore);
		remoteStatus = {
			type: "inactive",
		};
	});
	const startRemoteFx = commandLock.withPermits(1)(
		Effect.gen(function* () {
			if (remoteStatus.type === "ready")
				return {
					overview: yield* readOverviewFx,
				};
			remoteStatus = {
				type: "starting",
			};
			yield* publishOverviewFx;
			let openedSession: McpTunnelSession | undefined;
			const started = yield* Effect.exit(
				Effect.gen(function* () {
					const ngrok = yield* storage.readNgrokFx;
					if (ngrok === undefined)
						return yield* Effect.fail(
							new Error(
								"Save an ngrok authtoken and domain in Tunnel settings first.",
							),
						);
					yield* storage.ensureSecretFx;
					yield* ensureHandlerFx;
					const origin = new URL(`https://${ngrok.domain}`);
					const mcpNodeHandlerFn = mcpHttp.readMcpHandlerFn();
					const artworkImageHandlerFn = mcpHttp.readArtworkImageHandlerFn();
					const boardScreenshotHandlerFn = mcpHttp.readBoardScreenshotHandlerFn();
					if (
						mcpNodeHandlerFn === undefined ||
						artworkImageHandlerFn === undefined ||
						boardScreenshotHandlerFn === undefined
					)
						return yield* Effect.fail(new Error("The MCP handler is unavailable."));
					const handler = yield* createRemoteHandlerFx({
						storage,
						mcpHandlerFn: mcpNodeHandlerFn,
						artworkImageHandlerFn,
						boardScreenshotHandlerFn,
						origin,
						runPromiseFn,
					});
					mcpHttp.setRemoteHandlerFn({
						handler,
						origin,
					});
					openedSession = yield* tunnel.openFx({
						authtoken: ngrok.authtoken,
						domain: ngrok.domain,
						port,
					});
					yield* checkRemoteFx(origin);
					return {
						origin,
						session: openedSession,
					};
				}),
			);
			if (Exit.isFailure(started)) {
				mcpHttp.setRemoteHandlerFn(undefined);
				if (openedSession !== undefined) yield* openedSession.closeFx.pipe(Effect.ignore);
				remoteStatus = {
					type: "unavailable",
					message: `Remote MCP could not start: ${String(started.cause)}`,
				};
			} else {
				tunnelSession = started.value.session;
				remoteStatus = {
					type: "ready",
					url: new URL("/api/mcp", started.value.origin).href,
				};
				void runPromiseFn(started.value.session.closedFx)
					.then(
						() => runPromiseFn(finishTunnelFx(started.value.session)),
						(cause) => runPromiseFn(finishTunnelFx(started.value.session, cause)),
					)
					.catch((cause) => console.error("Remote MCP tunnel settlement failed.", cause));
			}
			const overview = yield* readOverviewFx;
			yield* Effect.sync(() => notifyOverviewChangedFn(overview));
			return {
				overview,
			};
		}),
	);
	const stopRemoteFx = commandLock.withPermits(1)(
		stopRemoteUnlockedFx.pipe(
			Effect.andThen(readOverviewFx),
			Effect.tap((overview) => Effect.sync(() => notifyOverviewChangedFn(overview))),
			Effect.map((overview) => ({
				overview,
			})),
		),
	);
	const resetRemoteAuthFx = commandLock.withPermits(1)(
		Effect.gen(function* () {
			yield* stopRemoteUnlockedFx;
			yield* storage.resetFx;
			const overview = yield* readOverviewFx;
			yield* Effect.sync(() => notifyOverviewChangedFn(overview));
			return {
				overview,
			};
		}),
	);
	const closeFx = commandLock.withPermits(1)(
		Effect.gen(function* () {
			mcpHttp.setRemoteHandlerFn(undefined);
			const session = tunnelSession;
			tunnelSession = undefined;
			if (session !== undefined) yield* session.closeFx.pipe(Effect.ignore);
			yield* closeHandlerFx.pipe(Effect.ignore);
		}),
	);
	return {
		handleRequestFn: mcpHttp.handleRequestFn,
		readLocalStatusFn: () => localStatus,
		readOverviewFx,
		publishOverviewFx,
		configureFx,
		startLocalFx,
		stopLocalFx,
		startRemoteFx,
		stopRemoteFx,
		resetRemoteAuthFx,
		readProjectContextFn: () => projectContext,
		setProjectContextFn: (projectId) => {
			if (projectContext !== projectId) mcpHttp.clearBoardScreenshotsFn();
			projectContext = projectId;
		},
		clearProjectContextFn: (projectId) => {
			if (projectContext !== projectId) return;
			mcpHttp.clearBoardScreenshotsFn();
			projectContext = undefined;
		},
		resetProjectContextFn: () => {
			mcpHttp.clearBoardScreenshotsFn();
			projectContext = undefined;
		},
		closeFx,
		closeSyncFn: () => {
			mcpHttp.setRemoteHandlerFn(undefined);
			const session = tunnelSession;
			tunnelSession = undefined;
			if (session !== undefined)
				void runPromiseFn(session.closeFx).catch((cause) =>
					console.error("Remote MCP tunnel could not close.", cause),
				);
			mcpHttp.closeSyncFn();
		},
	} satisfies ServerOwnership;
});
