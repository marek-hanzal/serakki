import { Effect } from "effect";
import { isMatching, match, P } from "ts-pattern";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";

import type { BackendClient } from "~studio/application-backend/type/BackendClient";
import type { BackendClients } from "~studio/application-backend/service/BackendClients";
import { BoardCommandSchema } from "~studio/authoring-mcp/schema/BoardCommandSchema";
import type { DiagnosticRecordSchema } from "~/application-diagnostics/schema/DiagnosticRecordSchema";
import { BoardCommandRequestFailureSchema } from "~studio/studio-board/schema/BoardCommandRequestFailureSchema";
import { BoardCommandBatchResultSchema } from "~studio/studio-board/schema/BoardCommandBatchResultSchema";
import { StudioMcpResultSchema } from "~studio/authoring-mcp/schema/StudioMcpResultSchema";
import type { StudioMcpRequestSchema } from "~studio/authoring-mcp/schema/StudioMcpRequestSchema";
import type { ProjectRefreshResultSchema } from "~studio/authoring-mcp/schema/ProjectRefreshResultSchema";

export namespace createStudioMcpRequestBridgeFx {
	export interface Output {
		readonly setOwnerFn: (sender: BackendClient, projectId: string) => void;
		readonly clearOwnerFn: (sender: BackendClient, projectId: string) => void;
		readonly runFx: (
			projectId: string,
			commands: BoardCommandSchema.Type["commands"],
		) => Effect.Effect<BoardCommandBatchResultSchema.Type, unknown, never>;
		readonly refreshProjectFx: (
			projectId: string,
		) => Effect.Effect<ProjectRefreshResultSchema.Type, unknown, never>;
		readonly respondFn: (client: BackendClient, candidate: unknown) => void;
		readonly closeFn: () => void;
	}
}

/** Correlates MCP requests with the exact connected client that owns the open project. */
export const createStudioMcpRequestBridgeFx = Effect.fn("createStudioMcpRequestBridgeFx")(
	function* ({
		writeDiagnosticRecordFx,
		clients,
	}: {
		readonly clients: BackendClients;
		readonly writeDiagnosticRecordFx: (
			record: DiagnosticRecordSchema.Type,
		) => Effect.Effect<void, unknown>;
	}) {
		const runPromiseFn = Effect.runPromiseWith(yield* Effect.context<never>());
		return yield* Effect.sync((): createStudioMcpRequestBridgeFx.Output => {
			const recordFn = (
				event: string,
				requestId: string,
				data: DiagnosticRecordSchema.Type["data"] = {},
			) => {
				void runPromiseFn(
					Effect.suspend(() =>
						writeDiagnosticRecordFx({
							category: [
								"studio",
								"mcp",
							],
							level: event === "mcp-request-failed" ? "warning" : "info",
							event,
							data: {
								requestId,
								...data,
							},
						}),
					).pipe(Effect.catchCause(() => Effect.void)),
				);
			};
			const failureFn = (
				failure: BoardCommandRequestFailureSchema.Type,
			): BoardCommandBatchResultSchema.Type => ({
				status: "failed",
				steps: [],
				screenshots: [],
				text: failure.message,
				failure,
			});
			let owner:
				| {
						sender: BackendClient;
						projectId: string;
				  }
				| undefined;
			const pending = new Map<
				string,
				{
					sender: BackendClient;
					projectId: string;
					resolveFn: (result: StudioMcpResultSchema.Type) => void;

					cleanupFn: () => void;
				}
			>();
			const rejectPendingFn = (
				id: string,
				code: BoardCommandRequestFailureSchema.Type["code"],
				message: string,
			) => {
				const request = pending.get(id);
				if (request === undefined) return;
				pending.delete(id);
				request.cleanupFn();
				let cancellation: BoardCommandRequestFailureSchema.Type["cancellation"] =
					"not_requested";
				if (clients.readFn(request.sender.id) === request.sender) {
					try {
						request.sender.sendFn({
							type: "mcp-cancel",
							id,
						});
						cancellation = "requested";
					} catch {
						/* A disconnected client cannot acknowledge cancellation. */
					}
				}
				recordFn("mcp-request-failed", id, {
					code,
					executionStatus: "unknown",
					cancellation,
					message,
				});
				request.resolveFn(
					failureFn({
						requestId: id,
						code,
						executionStatus: "unknown",
						cancellation,
						message,
					}),
				);
			};
			const clearOwnerFn = (sender: BackendClient, projectId: string) => {
				if (owner?.sender === sender && owner.projectId === projectId) owner = undefined;
				for (const [id, request] of pending) {
					if (request.sender !== sender || request.projectId !== projectId) continue;
					rejectPendingFn(
						id,
						"owner_changed",
						"The Studio project changed before the MCP request completed.",
					);
				}
			};
			const readResponseDiagnosticFn = (result: StudioMcpResultSchema.Type) =>
				match(result)
					.with(
						{
							failure: P.select(),
						},
						({ executionStatus, cancellation }) => ({
							executionStatus,
							cancellation,
						}),
					)
					.otherwise(({ status }) => ({
						executionStatus: status,
						cancellation: "not_requested",
					}));
			const onResponseFn = (sender: BackendClient, candidate: unknown) => {
				if (
					!isMatching(
						{
							id: P.string,
						},
						candidate,
					)
				)
					return;
				const request = pending.get(candidate.id);
				const result = StudioMcpResultSchema.safeParse(
					match<unknown>(candidate)
						.with(
							{
								result: P.select(),
							},
							(result) => result,
						)
						.otherwise(() => undefined),
				);
				if (request === undefined) {
					// A late response is evidence, never a second settlement or cancellation confirmation for the caller.
					if (owner?.sender === sender && result.success)
						recordFn(
							"mcp-request-late-response",
							candidate.id,
							readResponseDiagnosticFn(result.data),
						);
					return;
				}
				if (request.sender !== sender) return;
				pending.delete(candidate.id);
				request.cleanupFn();
				if (result.success) {
					recordFn(
						"mcp-request-settled",
						candidate.id,
						readResponseDiagnosticFn(result.data),
					);
					request.resolveFn(result.data);
				} else {
					recordFn("mcp-request-failed", candidate.id, {
						code: "invalid_response",
						executionStatus: "unknown",
					});
					request.resolveFn(
						failureFn({
							requestId: candidate.id,
							code: "invalid_response",
							executionStatus: "unknown",
							cancellation: "not_requested",
							message: "Invalid Studio MCP response.",
						}),
					);
				}
			};
			const unsubscribeFn = clients.subscribeDisconnectFn((client) => {
				if (owner?.sender === client) clearOwnerFn(client, owner.projectId);
			});
			const runRequestFx = (
				projectId: string,
				request:
					| Omit<
							Extract<
								StudioMcpRequestSchema.Type,
								{
									kind: "board";
								}
							>,
							"id" | "projectId"
					  >
					| {
							readonly kind: "refresh";
					  },
			) =>
				Effect.flatMap(RuntimeIdentityFx, (identityFx) =>
					Effect.flatMap(identityFx, (id) =>
						Effect.tryPromise({
							try: (signal) =>
								new Promise<StudioMcpResultSchema.Type>((resolveFn) => {
									recordFn("mcp-request-started", id, {
										kind: request.kind,
										commandCount:
											request.kind === "board" ? request.commands.length : 0,
										timeoutMs: 120_000,
									});
									const target = owner;
									if (
										target === undefined ||
										target.projectId !== projectId ||
										clients.readFn(target.sender.id) !== target.sender
									) {
										recordFn("mcp-request-failed", id, {
											code: "admission",
											executionStatus: "not_started",
											kind: request.kind,
										});
										resolveFn(
											failureFn({
												code: "admission",
												executionStatus: "not_started",
												cancellation: "not_requested",
												requestId: id,
												message:
													"Open this project in the Studio before requesting Board execution or Refresh.",
											}),
										);
										return;
									}
									const timeout = setTimeout(
										() =>
											rejectPendingFn(
												id,
												"timeout",
												"Studio MCP request timed out. Renderer settlement is unknown; reread source and runtime state before retrying.",
											),
										120_000,
									);
									const onAbortFn = () =>
										rejectPendingFn(
											id,
											"cancelled",
											"Studio MCP cancellation was requested; renderer settlement is unknown.",
										);
									signal.addEventListener("abort", onAbortFn, {
										once: true,
									});
									pending.set(id, {
										sender: target.sender,
										projectId,
										resolveFn,
										cleanupFn: () => {
											clearTimeout(timeout);
											signal.removeEventListener("abort", onAbortFn);
										},
									});
									try {
										target.sender.sendFn({
											type: "mcp-request",
											request: {
												...request,
												id,
												projectId,
											},
										});
									} catch (cause) {
										rejectPendingFn(
											id,
											"transport",
											cause instanceof Error ? cause.message : String(cause),
										);
									}
								}),
							catch: (cause) => cause,
						}),
					),
				);
			return {
				setOwnerFn: (sender, projectId) => {
					if (
						owner !== undefined &&
						(owner.sender !== sender || owner.projectId !== projectId)
					)
						clearOwnerFn(owner.sender, owner.projectId);
					owner = {
						sender,
						projectId,
					};
				},
				clearOwnerFn,
				runFx: (projectId, commands) =>
					runRequestFx(projectId, {
						kind: "board",
						commands,
					}).pipe(
						Effect.flatMap((result) =>
							result.status === "refreshed"
								? Effect.fail(
										new Error("Invalid Refresh response to a Board request."),
									)
								: Effect.succeed(result),
						),
					),
				refreshProjectFx: (projectId) =>
					runRequestFx(projectId, {
						kind: "refresh",
					}).pipe(
						Effect.flatMap((result) =>
							match(result)
								.with(
									{
										status: "refreshed",
										projectId,
									},
									(result) => Effect.succeed(result),
								)
								.with(
									{
										status: "failed",
									},
									({ text }) => Effect.fail(new Error(text)),
								)
								.otherwise(() =>
									Effect.fail(new Error("Invalid Studio Refresh response.")),
								),
						),
					),
				respondFn: onResponseFn,
				closeFn: () => {
					unsubscribeFn();
					for (const id of pending.keys())
						rejectPendingFn(
							id,
							"cancelled",
							"Studio MCP stopped; renderer settlement is unknown.",
						);
					owner = undefined;
				},
			};
		});
	},
);
