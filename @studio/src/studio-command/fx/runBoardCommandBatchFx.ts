// long-file: 652 lines; one ordered Board command batch: every command branch shares the replaceable session, direction pacing, step log and Markdown result it builds.
import { match } from "ts-pattern";
import type { createBoardDirectionFx } from "~studio/studio-command/fx/createBoardDirectionFx";
import { readRuntimeInspectionFn } from "~studio/studio-board/fn/readRuntimeInspectionFn";
import { formatRuntimeInspectionFn } from "~studio/studio-board/fn/formatRuntimeInspectionFn";
import { readSingleLineValueFn } from "~studio/single-line-text/fn/readSingleLineValueFn";
import { escapeJsonLineSeparatorsFn } from "~studio/single-line-text/fn/escapeJsonLineSeparatorsFn";
import type { StudioBoardModeSchema } from "~studio/studio-board/schema/StudioBoardModeSchema";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { Clock, Effect, Exit, Option } from "effect";
import type { ApplicationDiagnostics } from "~/diagnostics/service/ApplicationDiagnostics";
import type { GameWorkerClient } from "~/game-worker/type/GameWorkerClient";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import { GameWorkerErrorSchema } from "~/game-worker/schema/GameWorkerErrorSchema";
import { requestGameWorkerFx } from "~/game-worker/fx/requestGameWorkerFx";
import type { BoardCommandSchema } from "~studio/studio-command/schema/BoardCommandSchema";
import type { BoardCommandBatchResultSchema } from "~studio/studio-command/schema/BoardCommandBatchResultSchema";
import { formatBoardLineStatusFn } from "~studio/studio-board/fn/formatBoardLineStatusFn";
import { formatBoardSnapshotTextFn } from "~studio/studio-board/fn/formatBoardSnapshotTextFn";
import { DropItemResultKind } from "~/item-interaction/constant/DropItemResultKind";
import { readExactCauseFailureFn } from "~/effect-cause/fn/readExactCauseFailureFn";
import { formatGameTimeFn } from "~studio/game-time/fn/formatGameTimeFn";

export namespace runBoardCommandBatchFx {
	export type Session = Pick<GameWorkerClient, "sessionId" | "getStatusFn" | "requestFn">;
	export interface Props {
		readonly project: ProjectPayloadSchema.Type;
		readonly session: runBoardCommandBatchFx.Session;
		readonly commands: BoardCommandSchema.Type["commands"];
		readonly createDirectionFx?: (
			session: runBoardCommandBatchFx.Session,
			commands: BoardCommandSchema.Type["commands"],
		) => Effect.Effect<createBoardDirectionFx.Output, unknown>;
		readonly requestId?: string;
		readonly writeDiagnosticRecordFx: ApplicationDiagnostics["writeDiagnosticRecordFx"];
		readonly readModeFn: () => StudioBoardModeSchema.Type;
		readonly resetSessionFx: (
			spaceUid?: number,
		) => Effect.Effect<runBoardCommandBatchFx.Session, unknown, never>;
		readonly setModeFx: (
			mode: StudioBoardModeSchema.Type,
		) => Effect.Effect<void, unknown, never>;
		readonly showSpaceFx: (
			session: runBoardCommandBatchFx.Session,
			space: number,
		) => Effect.Effect<void, unknown, never>;
		readonly captureBoardFx: (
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
	showSpaceFx,
	requestId,
	writeDiagnosticRecordFx,
	createDirectionFx,
}: runBoardCommandBatchFx.Props) {
	let session = initialSession;
	const requestFx = <Operation extends GameWorkerProtocolSchema.Operation>(request: Operation) =>
		requestGameWorkerFx({
			game: session,
			request,
		});
	const readInstanceFx = (itemId: number) =>
		requestFx({
			op: "item.instances",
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
		Effect.suspend(() =>
			writeDiagnosticRecordFx({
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
			}),
		).pipe(Effect.catchCause(() => Effect.void));
	// Tool admission activates the Worker; screenshot capture separately requires a mounted Board.
	yield* requestFx({
		op: "session.activate",
		payload: {},
	});
	let direction: createBoardDirectionFx.Output | undefined;
	let started: number | undefined;
	let pausedMs = 0;
	const acquireDirectionFx = Effect.gen(function* () {
		if (direction !== undefined) return direction;
		if (createDirectionFx === undefined)
			return yield* Effect.fail(
				new Error("Open the Studio Board before directing its presentation."),
			);
		direction = yield* Effect.acquireRelease(
			createDirectionFx(session, commands),
			(owner) => owner.closeFx,
		);
		return direction;
	});
	const waitForCommandFx = (command: BoardCommandSchema.Command) =>
		Effect.gen(function* () {
			const presentation =
				command.type === "camera" ||
				command.type === "pointer" ||
				command.type === "button";
			if (presentation) yield* acquireDirectionFx;
			if (command.atMs !== undefined) {
				if (presentation || command.atMs > 0) started ??= yield* Clock.currentTimeMillis;
				if (started !== undefined) {
					while (true) {
						const elapsed = (yield* Clock.currentTimeMillis) - started - pausedMs;
						if (elapsed >= command.atMs) break;
						if (direction !== undefined) yield* direction.frameFx(elapsed);
						yield* Effect.sleep(Math.min(16, command.atMs - elapsed));
					}
					if (direction !== undefined) yield* direction.frameFx(command.atMs);
				}
			}
		});
	for (const [index, command] of commands.entries()) {
		yield* recordStepFx(command, index, "started");
		// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: One timed step uses the current session and direction owner through reset or mutation and returns the receipt of exactly that completed command.
		const step = Effect.gen(function* () {
			yield* waitForCommandFx(command);
			// Each command yields its own Effect program; a switch keeps that ordering and the narrowed payload in this generator.
			switch (command.type) {
				case "camera":
				case "pointer":
				case "button": {
					const owner = yield* acquireDirectionFx;
					const before = yield* Clock.currentTimeMillis;
					yield* owner.commandFx(command);
					pausedMs += (yield* Clock.currentTimeMillis) - before;
					return match(command)
						.with(
							{
								type: "camera",
							},
							({ data }) => ({
								type: "camera" as const,
								result: data,
								text: "Applied camera direction.",
							}),
						)
						.with(
							{
								type: "pointer",
							},
							({ data }) => ({
								type: "pointer" as const,
								result: data,
								text: "Applied pointer direction.",
							}),
						)
						.with(
							{
								type: "button",
							},
							({ data }) => ({
								type: "button" as const,
								result: data,
								text: "Applied button direction.",
							}),
						)
						.exhaustive();
				}
				case "reset":
					if (direction !== undefined) {
						yield* direction.closeFx;
						direction = undefined;
					}
					session = yield* resetSessionFx(command.data?.spaceUid);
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
						op: "space.reset",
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
						op: "item.spawn",
						payload: {
							itemUid,
							origin: {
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
						text: `Spawned item ${readSingleLineValueFn(itemUid)} [instance:${readSingleLineValueFn(created.itemId)}] at Space ${readSingleLineValueFn(space)} (${created.location.position.x}, ${created.location.position.y}).`,
					};
				}
				case "remove_item": {
					yield* requireManualFx;
					const item = yield* readInstanceFx(command.data.itemId);
					const result = yield* requestFx({
						op: "item.remove",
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
				case "start_line": {
					yield* requireManualFx;
					const { ownerItemId, productionUid } = command.data;
					const request = yield* requestFx({
						op: "production.start",
						payload: {
							origin: {
								kind: "tool",
							},
							ownerItemId,
							productionUid,
						},
					});
					return {
						type: "start_line" as const,
						result: {
							jobId: request.jobId,
							ownerItemId,
							productionUid: request.productionUid,
						},
						text: `Started Job ${readSingleLineValueFn(request.jobId)} on item instance ${readSingleLineValueFn(ownerItemId)}, line ${readSingleLineValueFn(request.productionUid)}. Inputs were paid atomically; completion waits for an eligible Tick.`,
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
							? `Cancelled active Job ${readSingleLineValueFn(command.data.jobId)} on item instance ${readSingleLineValueFn(command.data.ownerItemId)}. Committed consumed material is not refunded.`
							: `No active Job ${readSingleLineValueFn(command.data.jobId)} belongs to item instance ${readSingleLineValueFn(command.data.ownerItemId)}; nothing changed.`,
					};
				}
				case "relocate_item": {
					yield* requireManualFx;
					const { itemId, targetSpace, x, y } = command.data;
					const result = yield* requestFx({
						op: "item.relocate",
						payload: {
							itemId,
							location: {
								space: targetSpace,
								position: {
									x,
									y,
								},
							},
						},
					});
					return {
						type: "relocate_item" as const,
						result,
						text: `Relocated instance ${readSingleLineValueFn(itemId)} to Space ${readSingleLineValueFn(targetSpace)} (${x}, ${y}); identity and owned state preserved.`,
					};
				}
				case "move": {
					yield* requireManualFx;
					const { itemId, space, x, y } = command.data;
					// One pinned tool read supplies both exact revisions; Board projections carry UI identity only.
					const {
						value: { instances },
					} = yield* requestFx({
						op: "item.instances",
						payload: {},
					});
					const source = instances.find((item) => item.itemId === itemId);
					if (source === undefined)
						return yield* Effect.fail(
							new Error(
								`Board item instance ${readSingleLineValueFn(itemId)} does not exist.`,
							),
						);
					const occupant = instances.find(
						({ location }) =>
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
				case "set_time": {
					yield* requireManualFx;
					const result = yield* requestFx({
						op: "world.setTime",
						payload: command.data,
					});
					return {
						type: "set_time" as const,
						result,
						text: `World time set to ${formatGameTimeFn(result.timeOfDayMs)}.`,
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
				case "show_space": {
					const result = yield* requestFx({
						op: "space.select",
						payload: command.data,
					});
					yield* showSpaceFx(session, result.space);
					return {
						type: "show_space" as const,
						result,
						text: `Displayed runtime Space ${readSingleLineValueFn(result.space)} (authored Space UID: ${readSingleLineValueFn(result.spaceUid)}).`,
					};
				}
				case "board": {
					const { value: layout } = yield* requestFx({
						op: "board.layout",
						payload: command.data ?? {},
					});
					const text = formatBoardSnapshotTextFn(layout);
					return {
						type: "board" as const,
						result: {
							space: layout.space,
							text,
						},
						text,
					};
				}
				case "line_status": {
					const { value } = yield* requestFx({
						op: "production.status",
						payload: command.data,
					});
					const status = value;
					return {
						type: "line_status" as const,
						result: status,
						text: formatBoardLineStatusFn(status),
					};
				}
				case "runtime": {
					const { value } = yield* requestFx({
						op: "state.inspect",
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
					if (command.data?.sections !== undefined && value.kind === "item") {
						const result = readRuntimeInspectionFn(value.value, command.data.sections);
						return {
							type: "runtime" as const,
							result,
							text: formatRuntimeInspectionFn(result),
						};
					}

					return {
						type: "runtime" as const,
						result: value.value,
						text:
							command.data?.itemId === undefined
								? "Complete runtime state captured for this step."
								: `Runtime details for live item instance ${escapeJsonLineSeparatorsFn(JSON.stringify(command.data.itemId))} captured for this step.`,
					};
				}
				case "instances": {
					const { value: result } = yield* requestFx({
						op: "item.instances",
						payload: command.data ?? {},
					});
					return {
						type: "instances" as const,
						result,
						text: `Read ${result.instances.length} live instance(s); ${result.missingItemIds.length} requested identity/identities missing.`,
					};
				}
				case "screenshot": {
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
}, Effect.scoped);
