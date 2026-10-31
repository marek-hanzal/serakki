import type { StudioBoardModeSchema } from "~/studio-board/schema/StudioBoardModeSchema";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { Effect, Exit, Option } from "effect";
import type { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { match } from "ts-pattern";

import { resetSpaceFx } from "~/space/fx/resetSpaceFx";

import type { GameSession } from "~/game-session/type/GameSession";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import type { BoardCommandSchema } from "~/authoring-mcp/schema/BoardCommandSchema";
import type { BoardCommandBatchResultSchema } from "~/studio-board/schema/BoardCommandBatchResultSchema";
import { readBoardSnapshotTextFn } from "~/studio-board/fn/readBoardSnapshotTextFn";
import { readRuntimeSnapshotFn } from "~/studio-board/fn/readRuntimeSnapshotFn";
import { readRuntimeInstancesFn } from "~/studio-board/fn/readRuntimeInstancesFn";
import { readBoardLineStatusFx } from "~/studio-board/fx/readBoardLineStatusFx";
import { formatBoardLineStatusFn } from "~/studio-board/fn/formatBoardLineStatusFn";
import { spawnCheatItemFx } from "~/game-cheat/fx/spawnCheatItemFx";
import { removeCheatItemFx } from "~/game-cheat/fx/removeCheatItemFx";
import { dropItemFx } from "~/item-interaction/fx/dropItemFx";
import { DropItemResultKind } from "~/item-interaction/constant/DropItemResultKind";
import { readGridLocationClaimAtFn } from "~/item-location/fn/readGridLocationClaimAtFn";
import { readGridLocationClaimsFn } from "~/item-location/fn/readGridLocationClaimsFn";
import { enqueueDefaultLineFx } from "~/line-execution/fx/enqueueDefaultLineFx";
import { enqueueLineFx } from "~/line-execution/fx/enqueueLineFx";
import { readLineInputAutofillCoverageFx } from "~/production-input/fx/readLineInputAutofillCoverageFx";
import { autofillLineInputFx } from "~/production-input/fx/autofillLineInputFx";
import { withdrawLineInputFx } from "~/production-input/fx/withdrawLineInputFx";
import { clearItemJobQueueFx } from "~/line-execution/fx/clearItemJobQueueFx";
import { cancelItemJobFx } from "~/line-execution/fx/cancelItemJobFx";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";

export namespace runBoardCommandBatchFx {
	export interface Props {
		readonly project: ProjectPayloadSchema.Type;
		readonly session: GameSession;
		readonly commands: BoardCommandSchema.Type["commands"];
		readonly requestId?: string;
		readonly writeDiagnosticRecordFx?: ApplicationDiagnostics["writeDiagnosticRecordFx"];
		readonly readModeFn: () => StudioBoardModeSchema.Type;
		readonly resetSessionFx: () => Effect.Effect<GameSession, unknown, never>;
		readonly setModeFx: (
			mode: StudioBoardModeSchema.Type,
		) => Effect.Effect<void, unknown, never>;
		readonly captureBoardFx?: (session: GameSession) => Effect.Effect<string, unknown, never>;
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
	const steps: Array<BoardCommandBatchResultSchema.Type["steps"][number]> = [];
	const screenshots: Array<{
		id: string;
		dataUrl: string;
	}> = [];
	const output = [
		"# Board command log",
		`Project: ${project.config.meta.title} [${project.projectId}]`,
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
			`ID: ${JSON.stringify(command.id)}`,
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
	for (const [index, command] of commands.entries()) {
		yield* recordStepFx(command, index, "started");
		// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: One ordered dispatcher keeps each Board operation, typed result and human summary beside the shared stop/skip boundary.
		const step = Effect.gen(function* () {
			// biome-ignore lint/plugin/no-switch: Commands execute distinct Effect programs with yield and session mutation; a switch keeps their ordering and narrowed payloads local.
			switch (command.type) {
				case "reset":
					session = yield* resetSessionFx();
					return {
						type: "reset" as const,
						result: {
							currentSpace: (yield* session.runFx(
								RuntimeFx.pipe(Effect.flatMap((service) => service.read)),
							)).currentSpace,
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
					if (readModeFn() !== "manual")
						return yield* Effect.fail(
							new Error("Switch the Board to manual mode before rebuilding a Space."),
						);
					yield* session.runFx(resetSpaceFx(command.data));
					return {
						type: "reset_space" as const,
						result: {
							...command.data,
						},
						text: `Rebuilt Space from definition ${command.data.spaceUid} to Space ${command.data.space}.`,
					};
				case "spawn_item": {
					if (readModeFn() !== "manual")
						return yield* Effect.fail(
							new Error("Switch the Board to manual mode before spawning an item."),
						);
					const { itemUid, space, x, y } = command.data;
					const plan = yield* session.runFx(
						spawnCheatItemFx({
							itemUid,
							exactLocation: {
								scope: "board",
								space,
								position: {
									x,
									y,
								},
							},
						}),
					);
					const created = plan.spawn[0];
					if (created === undefined)
						return yield* Effect.die("A successful cheat spawn created no item.");
					return {
						type: "spawn_item" as const,
						result: {
							itemId: created.id,
							itemUid: created.item.uid,
							location: created.location,
						},
						text: `Spawned item ${itemUid} [instance:${created.id}] at Space ${space} (${x}, ${y}).`,
					};
				}
				case "remove_item": {
					if (readModeFn() !== "manual")
						return yield* Effect.fail(
							new Error("Switch the Board to manual mode before removing an item."),
						);
					const runtime = yield* session.runFx(
						RuntimeFx.pipe(Effect.flatMap((service) => service.read)),
					);
					const item = runtime.items.find((item) => item.id === command.data.itemId);
					if (item === undefined)
						return yield* Effect.fail(
							new Error(`Item instance ${command.data.itemId} does not exist.`),
						);
					const removed = yield* session.runFx(
						removeCheatItemFx({
							itemId: item.id,
							revision: item.revision,
						}),
					);
					return {
						type: "remove_item" as const,
						result: {
							itemId: removed.id,
							itemUid: removed.item.uid,
							previousLocation: removed.location,
						},
						text: `Removed item ${removed.item.uid} [instance:${removed.id}].`,
					};
				}
				case "enqueue_line": {
					if (readModeFn() !== "manual")
						return yield* Effect.fail(
							new Error("Switch the Board to manual mode before enqueuing a line."),
						);
					const { ownerItemId, executionUid } = command.data;
					const request = yield* session.runFx(
						executionUid === undefined
							? enqueueDefaultLineFx({
									ownerItemId,
								})
							: enqueueLineFx({
									ownerItemId,
									executionUid,
								}),
					);
					const runtime = yield* session.runFx(
						RuntimeFx.pipe(Effect.flatMap((service) => service.read)),
					);
					const coverage = yield* session
						.runFx(
							readLineInputAutofillCoverageFx({
								ownerItemId,
								executionUid: request.executionUid,
								runtime,
							}),
						)
						.pipe(Effect.option);
					const materialStatus = match(coverage)
						.with(
							{
								_tag: "None",
							},
							() => "Material coverage could not be read.",
						)
						.with(
							{
								_tag: "Some",
								value: {
									type: "complete",
								},
							},
							({ value }) =>
								`Material coverage now: complete; ${value.plan.entry.length} Board source item(s) available for Autofill.`,
						)
						.with(
							{
								_tag: "Some",
								value: {
									type: "incomplete",
								},
							},
							({ value }) =>
								`Material coverage now: incomplete; ${value.plan.remainingMissingQuantity} material item(s) missing after available Autofill sources.`,
						)
						.exhaustive();
					return {
						type: "enqueue_line" as const,
						result: {
							requestId: request.id,
							ownerItemId,
							executionUid: request.executionUid,
						},
						text: `Queued request ${request.id} for item instance ${ownerItemId}, line ${request.executionUid}. ${materialStatus} No Job or Autofill has run yet; use tick to dispatch.`,
					};
				}
				case "autofill_input": {
					if (readModeFn() !== "manual")
						return yield* Effect.fail(
							new Error("Switch the Board to manual mode before filling an input."),
						);
					const scheduled = yield* session.runFx(autofillLineInputFx(command.data));
					return {
						type: "autofill_input" as const,
						result: {
							...command.data,
							scheduledItemCount: scheduled,
						},
						text: `Autofill scheduled ${scheduled} item(s) for input ${command.data.inputIndex} of line ${command.data.executionUid} on item instance ${command.data.ownerItemId}. No Job was enqueued or started; use tick to advance delivery.`,
					};
				}
				case "withdraw_input": {
					if (readModeFn() !== "manual")
						return yield* Effect.fail(
							new Error(
								"Switch the Board to manual mode before withdrawing an input.",
							),
						);
					const { amount = "one", ...target } = command.data;
					const result = yield* session.runFx(
						withdrawLineInputFx({
							...target,
							amount,
						}),
					);
					return {
						type: "withdraw_input" as const,
						result: {
							...target,
							withdrawnItemCount: result.withdrawnItemCount,
						},
						text: `Withdrew ${result.withdrawnItemCount} buffered item(s) from input ${target.inputIndex} of line ${target.executionUid} on item instance ${target.ownerItemId}; pending requests for this line were cleared.`,
					};
				}
				case "clear_queue": {
					if (readModeFn() !== "manual")
						return yield* Effect.fail(
							new Error(
								"Switch the Board to manual mode before clearing queued work.",
							),
						);
					const cleared = yield* session.runFx(clearItemJobQueueFx(command.data));
					return {
						type: "clear_queue" as const,
						result: {
							ownerItemId: command.data.ownerItemId,
							clearedRequestIds: cleared.map((request) => request.id),
						},
						text: `Cleared ${cleared.length} pending request(s) for item instance ${command.data.ownerItemId}${cleared.length === 0 ? "." : `: ${cleared.map((request) => request.id).join(", ")}.`} Active Jobs were not cancelled.`,
					};
				}
				case "cancel_job": {
					if (readModeFn() !== "manual")
						return yield* Effect.fail(
							new Error("Switch the Board to manual mode before cancelling a Job."),
						);
					const cancelled = yield* session.runFx(cancelItemJobFx(command.data));
					return {
						type: "cancel_job" as const,
						result: {
							...command.data,
							cancelled,
						},
						text: cancelled
							? `Cancelled active Job ${command.data.jobId} on item instance ${command.data.ownerItemId}. Committed consumed material is not refunded; pending requests remain unless the owner ended.`
							: `No active Job ${command.data.jobId} belongs to item instance ${command.data.ownerItemId}; nothing changed.`,
					};
				}
				case "move": {
					if (readModeFn() !== "manual")
						return yield* Effect.fail(
							new Error("Switch the Board to manual mode before moving an item."),
						);
					const { itemId, space, x, y } = command.data;
					const runtime = yield* session.runFx(
						RuntimeFx.pipe(Effect.flatMap((service) => service.read)),
					);
					const source = runtime.items.find((item) => item.id === itemId);
					if (source === undefined || source.location.scope !== "board")
						return yield* Effect.fail(
							new Error(`Board item instance ${itemId} does not exist.`),
						);
					const location = {
						scope: "board" as const,
						space,
						position: {
							x,
							y,
						},
					};
					const claim = readGridLocationClaimAtFn({
						claims: readGridLocationClaimsFn({
							runtime,
						}),
						location,
					});
					const occupant =
						claim?.kind === "occupant"
							? runtime.items.find((item) => item.id === claim.itemId)
							: undefined;
					if (claim?.kind === "occupant" && occupant === undefined)
						return yield* Effect.die("A claimed Board cell has no runtime occupant.");
					const result = yield* session.runFx(
						dropItemFx({
							sourceItemId: source.id,
							sourceRevision: source.revision,
							sourceLocation: source.location,
							target: {
								kind: "slot",
								location,
								occupant:
									occupant === undefined
										? null
										: {
												itemId: occupant.id,
												revision: occupant.revision,
											},
							},
						}),
					);
					if (result.kind === DropItemResultKind.Reject)
						return yield* Effect.fail(new Error(`Move rejected: ${result.reason}.`));
					return {
						type: "move" as const,
						result: result,
						text: `Player drop result: ${result.kind}.`,
					};
				}
				case "tick":
					if (readModeFn() !== "manual")
						return yield* Effect.fail(
							new Error("Switch the Board to manual mode before ticking."),
						);
					yield* session.runFx(
						advanceRuntimeElapsedFx({
							elapsedMs: command.data.elapsedMs,
						}),
					);
					return {
						type: "tick" as const,
						result: {
							elapsedMs: command.data.elapsedMs,
							steps: command.data.elapsedMs / 100,
						},
						text: `Advanced ${command.data.elapsedMs} ms (${command.data.elapsedMs / 100} simulation steps).`,
					};
				case "board": {
					const runtime = yield* session.runFx(
						RuntimeFx.pipe(Effect.flatMap((service) => service.read)),
					);
					const text = readBoardSnapshotTextFn({
						config: project.config,
						runtime,
						space: command.data.space ?? runtime.currentSpace,
					});
					return {
						type: "board" as const,
						result: {
							space: command.data.space ?? runtime.currentSpace,
							text,
						},
						text,
					};
				}
				case "line_status": {
					const runtime = yield* session.runFx(
						RuntimeFx.pipe(Effect.flatMap((service) => service.read)),
					);
					const status = yield* session.runFx(
						readBoardLineStatusFx({
							ownerItemId: command.data.ownerItemId,
							runtime,
						}),
					);
					return {
						type: "line_status" as const,
						result: status,
						text: formatBoardLineStatusFn(status),
					};
				}
				case "runtime": {
					const runtime = yield* session.runFx(
						RuntimeFx.pipe(Effect.flatMap((service) => service.read)),
					);
					const snapshot = readRuntimeSnapshotFn(runtime, command.data?.itemId);
					if (snapshot === undefined)
						return yield* Effect.fail(
							new Error(`Live item instance ${command.data?.itemId} does not exist.`),
						);
					return {
						type: "runtime" as const,
						result: snapshot,
						text:
							command.data?.itemId === undefined
								? "Complete runtime snapshot is in this step’s structured result."
								: `Runtime details for live item instance ${JSON.stringify(command.data.itemId)} are in this step’s structured result.`,
					};
				}
				case "instances": {
					const runtime = yield* session.runFx(
						RuntimeFx.pipe(Effect.flatMap((service) => service.read)),
					);
					const result = readRuntimeInstancesFn(runtime, command.data ?? {});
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
			const error = String(failure.value);
			steps.push({
				id: command.id,
				type: command.type,
				status: "failed",
				error,
			});
			output.push(sectionFn(index, command, "failed", error));
			for (const [skippedIndex, skippedCommand] of commands.entries()) {
				if (skippedIndex <= index) continue;
				const error = `Skipped after command ${JSON.stringify(command.id)} failed.`;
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
					`Failed command: ${JSON.stringify(failedStep.id)}. Earlier successful commands remain committed; failed steps may have applied effects before failing. Later steps were not run. Read a snapshot before retrying.`,
				]),
	);
	return {
		status,
		steps,
		text: output.join("\n\n"),
		screenshots,
	} satisfies BoardCommandBatchResultSchema.Type;
});
