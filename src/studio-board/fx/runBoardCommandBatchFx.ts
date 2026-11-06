import { readSingleLineValueFn } from "~/game-config-diagnostic/fn/readSingleLineValueFn";
import { escapeJsonLineSeparatorsFn } from "~/game-config-diagnostic/fn/escapeJsonLineSeparatorsFn";
import { match } from "ts-pattern";
import type { StudioBoardModeSchema } from "~/studio-board/schema/StudioBoardModeSchema";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { Effect, Exit, Option } from "effect";
import type { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import type { GameWorkerClient } from "~/game-worker/type/GameWorkerClient";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import { GameWorkerErrorSchema } from "~/game-worker/schema/GameWorkerErrorSchema";
import { requestGameWorkerFx } from "~/game-worker/fx/requestGameWorkerFx";
import type { BoardCommandSchema } from "~/authoring-mcp/schema/BoardCommandSchema";
import type { BoardCommandBatchResultSchema } from "~/studio-board/schema/BoardCommandBatchResultSchema";
import { formatBoardLineStatusFn } from "~/studio-board/fn/formatBoardLineStatusFn";
import { DropItemResultKind } from "~/item-interaction/constant/DropItemResultKind";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";

export namespace runBoardCommandBatchFx {
	export type Session = Pick<GameWorkerClient, "sessionId" | "getStatusFn" | "requestFn">;
	export interface Props {
		readonly project: ProjectPayloadSchema.Type;
		readonly session: runBoardCommandBatchFx.Session;
		readonly commands: BoardCommandSchema.Type["commands"];
		readonly requestId?: string;
		readonly writeDiagnosticRecordFx?: ApplicationDiagnostics["writeDiagnosticRecordFx"];
		readonly readModeFn: () => StudioBoardModeSchema.Type;
		readonly resetSessionFx: () => Effect.Effect<
			runBoardCommandBatchFx.Session,
			unknown,
			never
		>;
		readonly setModeFx: (
			mode: StudioBoardModeSchema.Type,
		) => Effect.Effect<void, unknown, never>;
		readonly captureBoardFx?: (
			session: runBoardCommandBatchFx.Session,
		) => Effect.Effect<string, unknown, never>;
	}
}

/** Runs ordered Studio Board actions and retains committed steps when a later step fails. */
export const runBoardCommandBatchFx = Effect.fn("runBoardCommandBatchFx")(function* ({
	project,
	session: initialSession,
	commands,
	readModeFn,
	resetSessionFx,
	setModeFx,
	captureBoardFx,
	requestId,
	writeDiagnosticRecordFx,
}: runBoardCommandBatchFx.Props) {
	let session = initialSession;
	const requestFx = <Operation extends GameWorkerProtocolSchema.Operation>(request: Operation) =>
		requestGameWorkerFx({
			game: session,
			request,
		});
	const readInstanceFx = (itemId: string) =>
		requestFx({
			op: "studio.instances",
			payload: {
				itemIds: [
					itemId,
				],
			},
		}).pipe(
			Effect.flatMap(({ value }) => {
				const item = value.instances[0];
				return item === undefined
					? Effect.fail(
							new Error(
								`Item instance ${readSingleLineValueFn(itemId)} does not exist.`,
							),
						)
					: Effect.succeed(item);
			}),
		);
	const requireManualFx = Effect.suspend(() =>
		readModeFn() === "manual"
			? Effect.void
			: Effect.fail(
					new Error("Switch the Board to manual mode before changing simulation state."),
				),
	);
	const steps: Array<BoardCommandBatchResultSchema.Type["steps"][number]> = [];
	const screenshots: Array<{
		id: string;
		dataUrl: string;
	}> = [];
	const output = [
		"# Board command log",
		`Project: ${readSingleLineValueFn(project.config.meta.title)} [${readSingleLineValueFn(project.projectId)}]`,
		`Revision: ${project.revision}`,
		`Board mode at start: ${readModeFn()}`,
	];
	const sectionFn = (
		index: number,
		command: BoardCommandSchema.Command,
		status: "success" | "failed" | "skipped",
		result: string,
	) => {
		let fenceLength = 3;
		for (const match of result.matchAll(/`+/g))
			fenceLength = Math.max(fenceLength, match[0].length + 1);
		const fence = "`".repeat(fenceLength);
		return [
			`## ${index + 1}. ${command.type}`,
			`ID: ${escapeJsonLineSeparatorsFn(JSON.stringify(command.id))}`,
			`Status: ${status}`,
			"Result:",
			`${fence}text\n${result}\n${fence}`,
		].join("\n\n");
	};
	const recordStepFx = (
		command: BoardCommandSchema.Command,
		index: number,
		status: "started" | "success" | "failed" | "interrupted",
	) =>
		Effect.suspend(
			() =>
				writeDiagnosticRecordFx?.({
					category: [
						"studio",
						"board",
					],
					event: "board-command-step",
					level: status === "failed" || status === "interrupted" ? "warning" : "info",
					data: {
						requestId: requestId ?? null,
						commandId: command.id.slice(0, 8192),
						commandIdTruncated: command.id.length > 8192,
						commandType: command.type,
						index,
						status,
					},
				}) ?? Effect.void,
		).pipe(Effect.catchCause(() => Effect.void));
	// An admitted tool batch owns readiness without requiring a mounted Pixi scene.
	yield* requestFx({
		op: "session.activate",
		payload: {},
	});
	for (const [index, command] of commands.entries()) {
		yield* recordStepFx(command, index, "started");
		// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: One ordered dispatcher keeps each Board operation, typed result and human summary beside the shared stop/skip boundary.
		const step = Effect.gen(function* () {
			// biome-ignore lint/plugin/no-switch: Commands execute distinct Effect programs with yield and session mutation; a switch keeps their ordering and narrowed payloads local.
			switch (command.type) {
				case "reset":
					session = yield* resetSessionFx();
					yield* requestFx({
						op: "session.activate",
						payload: {},
					});
					return {
						type: "reset" as const,
						result: {
							currentSpace: session.getStatusFn().currentSpace,
						},
						text: "Board reset to its authored start state.",
					};
				case "mode":
					yield* setModeFx(command.data.mode);
					return {
						type: "mode" as const,
						result: {
							mode: readModeFn(),
						},
						text: `Mode: ${readModeFn()}`,
					};
				case "reset_space":
					yield* requireManualFx;
					yield* requestFx({
						op: "studio.resetSpace",
						payload: command.data,
					});
					return {
						type: "reset_space" as const,
						result: {
							...command.data,
						},
						text: `Rebuilt Space from definition ${readSingleLineValueFn(command.data.spaceUid)} to Space ${readSingleLineValueFn(command.data.space)}.`,
					};
				case "spawn_item": {
					yield* requireManualFx;
					const { itemUid, space, x, y } = command.data;
					const created = yield* requestFx({
						op: "cheat.spawnItem",
						payload: {
							itemUid,
							exactLocation: {
								scope: "board",
								space,
								position: {
									x,
									y,
								},
							},
						},
					});
					return {
						type: "spawn_item" as const,
						result: {
							itemId: created.itemId,
							itemUid: created.itemUid,
							location: created.location,
						},
						text: `Spawned item ${readSingleLineValueFn(itemUid)} [instance:${readSingleLineValueFn(created.itemId)}] at Space ${readSingleLineValueFn(space)} (${x}, ${y}).`,
					};
				}
				case "remove_item": {
					yield* requireManualFx;
					const item = yield* readInstanceFx(command.data.itemId);
					const result = yield* requestFx({
						op: "cheat.removeItem",
						payload: {
							origin: {
								kind: "tool",
							},
							item: {
								itemId: item.itemId,
								revision: item.revision,
							},
						},
					});
					if (!result.removed)
						return yield* Effect.fail(
							new Error(
								`Item instance ${readSingleLineValueFn(item.itemId)} changed before removal.`,
							),
						);
					return {
						type: "remove_item" as const,
						result: {
							itemId: item.itemId,
							itemUid: item.itemUid,
							previousLocation: item.location,
						},
						text: `Removed item ${readSingleLineValueFn(item.itemUid)} [instance:${readSingleLineValueFn(item.itemId)}].`,
					};
				}
				case "enqueue_line": {
					yield* requireManualFx;
					const { ownerItemId, executionUid } = command.data;
					const request = yield* requestFx({
						op: "production.enqueue",
						payload: {
							origin: {
								kind: "tool",
							},
							ownerItemId,
							selection:
								executionUid === undefined
									? {
											kind: "default",
										}
									: {
											kind: "execution",
											executionUid,
										},
						},
					});
					const status = yield* requestFx({
						op: "studio.productionStatus",
						payload: {
							ownerItemId,
						},
					}).pipe(Effect.option);
					const coverage = Option.isSome(status)
						? status.value.value.lines.find(
								(line) => line.executionUid === request.executionUid,
							)?.autofill
						: undefined;
					const materialStatus = match(coverage)
						.with(undefined, () => "Material coverage could not be read.")
						.with(
							{
								complete: true,
							},
							(value) =>
								`Material coverage now: complete; ${value.selectedItemCount} Board source item(s) available for Autofill.`,
						)
						.with(
							{
								complete: false,
							},
							(value) =>
								`Material coverage now: incomplete; ${value.missingQuantity} material item(s) missing after available Autofill sources.`,
						)
						.exhaustive();
					return {
						type: "enqueue_line" as const,
						result: {
							requestId: request.queueRequestId,
							ownerItemId,
							executionUid: request.executionUid,
						},
						text: `Queued request ${readSingleLineValueFn(request.queueRequestId)} for item instance ${readSingleLineValueFn(ownerItemId)}, line ${readSingleLineValueFn(request.executionUid)}. ${materialStatus} No Job or Autofill has run yet; use tick to dispatch.`,
					};
				}
				case "autofill_input": {
					yield* requireManualFx;
					const { scheduledItemCount } = yield* requestFx({
						op: "input.autofill",
						payload: {
							origin: {
								kind: "tool",
							},
							...command.data,
						},
					});
					return {
						type: "autofill_input" as const,
						result: {
							...command.data,
							scheduledItemCount,
						},
						text: `Autofill scheduled ${scheduledItemCount} item(s) for input ${command.data.inputIndex} of line ${readSingleLineValueFn(command.data.executionUid)} on item instance ${readSingleLineValueFn(command.data.ownerItemId)}. No Job was enqueued or started; use tick to advance delivery.`,
					};
				}
				case "withdraw_input": {
					yield* requireManualFx;
					const { amount = "one", ...target } = command.data;
					const result = yield* requestFx({
						op: "input.withdraw",
						payload: {
							origin: {
								kind: "tool",
							},
							...target,
							amount,
						},
					});
					return {
						type: "withdraw_input" as const,
						result: {
							...target,
							withdrawnItemCount: result.withdrawnItemCount,
						},
						text: `Withdrew ${result.withdrawnItemCount} buffered item(s) from input ${target.inputIndex} of line ${readSingleLineValueFn(target.executionUid)} on item instance ${readSingleLineValueFn(target.ownerItemId)}; pending requests for this line were cleared.`,
					};
				}
				case "clear_queue": {
					yield* requireManualFx;
					const { removedQueueRequestIds: cleared } = yield* requestFx({
						op: "production.clearQueue",
						payload: {
							origin: {
								kind: "tool",
							},
							...command.data,
						},
					});
					return {
						type: "clear_queue" as const,
						result: {
							ownerItemId: command.data.ownerItemId,
							clearedRequestIds: cleared,
						},
						text: `Cleared ${cleared.length} pending request(s) for item instance ${readSingleLineValueFn(command.data.ownerItemId)}${cleared.length === 0 ? "." : `: ${cleared.map(readSingleLineValueFn).join(", ")}.`} Active Jobs were not cancelled.`,
					};
				}
				case "cancel_job": {
					yield* requireManualFx;
					const { cancelled } = yield* requestFx({
						op: "production.cancelJob",
						payload: {
							origin: {
								kind: "tool",
							},
							...command.data,
						},
					});
					return {
						type: "cancel_job" as const,
						result: {
							...command.data,
							cancelled,
						},
						text: cancelled
							? `Cancelled active Job ${readSingleLineValueFn(command.data.jobId)} on item instance ${readSingleLineValueFn(command.data.ownerItemId)}. Committed consumed material is not refunded; pending requests remain unless the owner ended.`
							: `No active Job ${readSingleLineValueFn(command.data.jobId)} belongs to item instance ${readSingleLineValueFn(command.data.ownerItemId)}; nothing changed.`,
					};
				}
				case "move": {
					yield* requireManualFx;
					const { itemId, space, x, y } = command.data;
					// One pinned tool read supplies both exact revisions; Board projections carry UI identity only.
					const {
						value: { instances },
					} = yield* requestFx({
						op: "studio.instances",
						payload: {},
					});
					const source = instances.find((item) => item.itemId === itemId);
					if (source?.location.scope !== "board")
						return yield* Effect.fail(
							new Error(
								`Board item instance ${readSingleLineValueFn(itemId)} does not exist.`,
							),
						);
					const occupant = instances.find(
						({ location }) =>
							location.scope === "board" &&
							location.space === space &&
							location.position.x === x &&
							location.position.y === y,
					);
					const result = yield* requestFx({
						op: "interaction.execute",
						payload: {
							kind: "exact",
							source: {
								itemId: source.itemId,
								revision: source.revision,
								location: source.location,
							},
							target: {
								kind: "slot",
								location: {
									scope: "board",
									space,
									position: {
										x,
										y,
									},
								},
								occupant:
									occupant === undefined
										? null
										: {
												itemId: occupant.itemId,
												revision: occupant.revision,
											},
							},
						},
					});
					if (result.kind === DropItemResultKind.Reject)
						return yield* Effect.fail(new Error(`Move rejected: ${result.reason}.`));
					return {
						type: "move" as const,
						result,
						text: `Player drop result: ${result.kind}.`,
					};
				}
				case "tick":
					yield* requireManualFx;
					yield* requestFx({
						op: "simulation.advance",
						payload: {
							steps: command.data.elapsedMs / 100,
						},
					});
					return {
						type: "tick" as const,
						result: {
							elapsedMs: command.data.elapsedMs,
							steps: command.data.elapsedMs / 100,
						},
						text: `Advanced ${command.data.elapsedMs} ms (${command.data.elapsedMs / 100} simulation steps).`,
					};
				case "board": {
					const { space, text } = yield* requestFx({
						op: "studio.boardText",
						payload: command.data,
					});
					return {
						type: "board" as const,
						result: {
							space,
							text,
						},
						text,
					};
				}
				case "line_status": {
					const { value } = yield* requestFx({
						op: "studio.productionStatus",
						payload: command.data,
					});
					const status = {
						...value,
						requests: value.requests.map(({ queueRequestId, ...request }) => ({
							...request,
							requestId: queueRequestId,
						})),
					};
					return {
						type: "line_status" as const,
						result: status,
						text: formatBoardLineStatusFn(status),
					};
				}
				case "runtime": {
					const { value } = yield* requestFx({
						op: "studio.inspectState",
						payload: {
							focus:
								command.data?.itemId === undefined
									? {
											kind: "world",
										}
									: {
											kind: "item",
											itemId: command.data.itemId,
										},
						},
					});
					if (value.kind === "not-found")
						return yield* Effect.fail(
							new Error(
								`Live item instance ${readSingleLineValueFn(String(command.data?.itemId))} does not exist.`,
							),
						);
					return {
						type: "runtime" as const,
						result: value.value,
						text:
							command.data?.itemId === undefined
								? "Complete runtime state is in this step’s structured result."
								: `Runtime details for live item instance ${escapeJsonLineSeparatorsFn(JSON.stringify(command.data.itemId))} are in this step’s structured result.`,
					};
				}
				case "instances": {
					const { value: result } = yield* requestFx({
						op: "studio.instances",
						payload: command.data ?? {},
					});
					return {
						type: "instances" as const,
						result,
						text: `Read ${result.instances.length} live instance(s); ${result.missingItemIds.length} requested identity/identities missing. See this step’s structured result.`,
					};
				}
				case "screenshot": {
					if (captureBoardFx === undefined)
						return yield* Effect.fail(
							new Error("Open the Studio Board page before taking a screenshot."),
						);
					const dataUrl = yield* captureBoardFx(session);
					screenshots.push({
						id: command.id,
						dataUrl,
					});
					return {
						type: "screenshot" as const,
						result: {
							mimeType: "image/png" as const,
						},
						text: "Captured the current visible Board canvas as PNG.",
					};
				}
			}
		});
		const result = yield* Effect.exit(
			step.pipe(Effect.onInterrupt(() => recordStepFx(command, index, "interrupted"))),
		);
		yield* recordStepFx(command, index, Exit.isFailure(result) ? "failed" : "success");
		if (Exit.isFailure(result)) {
			const failure = readExactCauseFailureFn(result.cause);
			// Only an isolated rejection has a settled step result; preserve every other Cause.
			if (Option.isNone(failure)) return yield* Effect.failCause(result.cause);
			const workerError = GameWorkerErrorSchema.safeParse(failure.value);
			const error = workerError.success ? workerError.data.message : String(failure.value);
			steps.push({
				id: command.id,
				type: command.type,
				status: "failed",
				error,
			});
			output.push(sectionFn(index, command, "failed", error));
			for (const [skippedIndex, skippedCommand] of commands.entries()) {
				if (skippedIndex <= index) continue;
				const error = `Skipped after command ${escapeJsonLineSeparatorsFn(JSON.stringify(command.id))} failed.`;
				steps.push({
					id: skippedCommand.id,
					type: skippedCommand.type,
					status: "skipped",
					error,
				});
				output.push(sectionFn(skippedIndex, skippedCommand, "skipped", error));
			}
			output.push("Earlier successful commands remain committed.");
			break;
		}
		const { text, ...outcome } = result.value;
		steps.push({
			id: command.id,
			...outcome,
			status: "success",
		});
		output.push(sectionFn(index, command, "success", text));
	}
	const failedStep = steps.find((step) => step.status === "failed");
	const status = failedStep === undefined ? "success" : "failed";
	output.splice(
		1,
		0,
		`Batch status: ${status}`,
		`Steps: ${steps.filter((step) => step.status === "success").length} succeeded, ${steps.filter((step) => step.status === "failed").length} failed, ${steps.filter((step) => step.status === "skipped").length} skipped.`,
		...(failedStep === undefined
			? []
			: [
					`Failed command: ${escapeJsonLineSeparatorsFn(JSON.stringify(failedStep.id))}. Earlier successful commands remain committed; failed steps may have applied effects before failing. Later steps were not run. Read a snapshot before retrying.`,
				]),
	);
	return {
		status,
		steps,
		text: output.join("\n\n"),
		screenshots,
	} satisfies BoardCommandBatchResultSchema.Type;
});
