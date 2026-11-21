// long-file: 401 lines; one MCP request correlation bridge: owner registration, pending requests, cancellation, response admission and diagnostics share one owner slot and pending map.
import { Effect } from "effect";
import type { StudioEventSchema } from "~studio/client/schema/StudioEventSchema";
import { isMatching, match, P } from "ts-pattern";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";

import type { BackendClient } from "~/client/type/BackendClient";
import type { BackendClients } from "~/client/service/BackendClients";
import { BoardCommandSchema } from "~studio/studio-command/schema/BoardCommandSchema";
import type { DiagnosticRecordSchema } from "~/diagnostics/schema/DiagnosticRecordSchema";
import { BoardCommandRequestFailureSchema } from "~studio/studio-command/schema/BoardCommandRequestFailureSchema";
import { BoardCommandBatchResultSchema } from "~studio/studio-command/schema/BoardCommandBatchResultSchema";
import { StudioCommandResultSchema } from "~studio/studio-command/schema/StudioCommandResultSchema";
import type { StudioCommandRequestSchema } from "~studio/studio-command/schema/StudioCommandRequestSchema";
import type { ProjectRefreshResultSchema } from "~studio/project-authoring/schema/ProjectRefreshResultSchema";

export namespace createStudioCommandBridgeFx {
	export interface Output {
		readonly readProjectIdFn: () => string | undefined;
		readonly setOwnerFn: (
			sender: BackendClient<StudioEventSchema.Type>,
			projectId: string,
		) => void;
		readonly clearOwnerFn: (
			sender: BackendClient<StudioEventSchema.Type>,
			projectId: string,
		) => void;
		readonly runFx: (
			projectId: string,
			commands: BoardCommandSchema.Type["commands"],
		) => Effect.Effect<BoardCommandBatchResultSchema.Type, unknown, never>;
		readonly refreshProjectFx: (
			projectId: string,
		) => Effect.Effect<ProjectRefreshResultSchema.Type, unknown, never>;
		readonly respondFn: (
			client: BackendClient<StudioEventSchema.Type>,
			candidate: unknown,
		) => void;
		readonly closeFn: () => void;
	}
}

/** Correlates MCP requests with the exact connected client that owns the open project. */
export const createStudioCommandBridgeFx = Effect.fn("createStudioCommandBridgeFx")(function* ({
	writeDiagnosticRecordFx,
	clients,
	activateFn,
}: {
	readonly clients: BackendClients<StudioEventSchema.Type>;
	readonly activateFn?: () => void;
	readonly writeDiagnosticRecordFx: (
		record: DiagnosticRecordSchema.Type,
	) => Effect.Effect<void, unknown>;
}) {
	const runPromiseFn = Effect.runPromiseWith(yield* Effect.context<never>());
	return yield* Effect.sync((): createStudioCommandBridgeFx.Output => {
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
							"command",
						],
						level: event === "studio-command-failed" ? "warning" : "info",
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
					sender: BackendClient<StudioEventSchema.Type>;
					projectId: string;
			  }
			| undefined;
		const pending = new Map<
			string,
			{
				sender: BackendClient<StudioEventSchema.Type>;
				projectId: string;
				resolveFn: (result: StudioCommandResultSchema.Type) => void;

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
						type: "studio-cancel",
						id,
					});
					cancellation = "requested";
				} catch {
					/* A disconnected client cannot acknowledge cancellation. */
				}
			}
			recordFn("studio-command-failed", id, {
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
		const clearOwnerFn = (sender: BackendClient<StudioEventSchema.Type>, projectId: string) => {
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
		const readResponseDiagnosticFn = (result: StudioCommandResultSchema.Type) =>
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
		const onResponseFn = (
			sender: BackendClient<StudioEventSchema.Type>,
			candidate: unknown,
		) => {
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
			const result = StudioCommandResultSchema.safeParse(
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
						"studio-command-late-response",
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
					"studio-command-settled",
					candidate.id,
					readResponseDiagnosticFn(result.data),
				);
				request.resolveFn(result.data);
			} else {
				recordFn("studio-command-failed", candidate.id, {
					code: "invalid_response",
					executionStatus: "unknown",
				});
				request.resolveFn(
					failureFn({
						requestId: candidate.id,
						code: "invalid_response",
						executionStatus: "unknown",
						cancellation: "not_requested",
						message: "Invalid Studio command response.",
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
							StudioCommandRequestSchema.Type,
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
							new Promise<StudioCommandResultSchema.Type>((resolveFn) => {
								recordFn("studio-command-started", id, {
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
									recordFn("studio-command-failed", id, {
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
											"Studio command request timed out. Renderer settlement is unknown; reread source and runtime state before retrying.",
										),
									120_000,
								);
								const onAbortFn = () =>
									rejectPendingFn(
										id,
										"cancelled",
										"Studio command cancellation was requested; renderer settlement is unknown.",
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
									if (
										request.kind === "board" &&
										request.commands.some(
											(command) =>
												command.type === "camera" ||
												command.type === "pointer" ||
												command.type === "button",
										)
									)
										activateFn?.();
									target.sender.sendFn({
										type: "studio-request",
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
			readProjectIdFn: () => owner?.projectId,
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
							? Effect.fail(new Error("Invalid Refresh response to a Board request."))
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
						"Studio command stopped; renderer settlement is unknown.",
					);
				owner = undefined;
			},
		};
	});
});
