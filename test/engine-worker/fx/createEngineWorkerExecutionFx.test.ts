import { fileURLToPath } from "node:url";
import { Effect, Exit } from "effect";
import { expect, it } from "vitest";
import { createEngineWorkerExecutionFx } from "~/engine-worker/fx/createEngineWorkerExecutionFx";
import { loadNativeGameEngineFx } from "~/engine-worker/fx/loadNativeGameEngineFx";
import { createTestEngineExecutionFx } from "~test/engine-worker/support/createTestEngineExecutionFx";
import { compileGameConfigFn } from "~/game-config/fn/compileGameConfigFn";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import { JobTestUids as U, createJobTestConfig } from "~test/production-job/support/jobTestConfig";

const addon = fileURLToPath(
	new URL("../../../.out/engine/native/serakki-engine.node", import.meta.url),
);

it("preserves native paid work and checkpoint authority across holds, restore and a failed final flush", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const authored = createJobTestConfig(2_000);
				const home = authored.spaces.find((space) => space.uid === U.home);
				if (home === undefined) throw new Error("Missing synthetic home.");
				home.board = [
					{
						itemUid: U.forge,
						x: 0,
						y: 0,
					},
					{
						itemUid: U.water,
						x: 1,
						y: 0,
					},
					{
						itemUid: U.water,
						x: 2,
						y: 0,
					},
					{
						itemUid: U.water,
						x: 3,
						y: 0,
					},
					{
						itemUid: U.tool,
						x: 4,
						y: 0,
					},
				];
				const open: GameWorkerProtocolSchema.Open = {
					config: compileGameConfigFn(authored),
					initial: {
						kind: "new",
					},
					preferences: {
						cheats: true,
						simpleMode: false,
					},
					simulation: {
						mode: "manual",
						speedUpMultiplier: 25,
					},
					persistence: {
						kind: "host",
						autosaveIntervalMs: 1_000_000,
					},
				};
				const writes: GameWorkerProtocolSchema.HostSave[] = [];
				let rejectNextSave = false;
				let active = false;
				const writeSaveFx = (save: GameWorkerProtocolSchema.HostSave) =>
					Effect.suspend(() => {
						if (rejectNextSave) {
							rejectNextSave = false;
							return Effect.fail(new Error("Synthetic host write refusal."));
						}
						writes.push(save);
						return Effect.succeed({
							coveredSequence: save.capturedAtSequence,
							status: "written" as const,
							writeId: `native-save:${writes.length}`,
							slot: save.slot,
							savedAtUnixMs: Date.now(),
						});
					});
				const factory = createEngineWorkerExecutionFx(loadNativeGameEngineFx(addon));
				const execution = yield* factory({
					sessionId: "native-owner",
					open,
					isSavingEnabledFn: () => active,
					writeSaveFx,
				});
				const initial = execution.readSnapshotFn();
				expect(initial.session.worldTime).toBe(720);
				active = true;
				yield* execution.setPlaybackFx(true);
				const admission = {
					manual: true,
					ephemeral: false,
				};
				const read = yield* execution.executeFx(
					{
						op: "board.read",
						payload: {},
					},
					admission,
					() => true,
				);
				if (read.op !== "board.read" || read.value.value.kind !== "ready")
					throw new Error("Missing native Board.");
				const board = read.value.value.board;
				const forge = board.actors.find((actor) => actor.itemUid === U.forge);
				if (forge === undefined) throw new Error("Missing native forge.");
				expect(forge).not.toHaveProperty("progressRatio");
				execution.setSelectionFn({
					viewRevision: 1,
					boardObservationRevision: 1,
					detail: {
						watchId: 1,
						target: {
							kind: "instance",
							itemId: forge.id,
						},
					},
				});
				const started = yield* execution.executeFx(
					{
						op: "production.start",
						payload: {
							origin: {
								kind: "tool",
							},
							ownerItemId: forge.id,
							productionUid: U.line,
						},
					},
					admission,
					() => true,
				);
				expect(started).toMatchObject({
					op: "production.start",
					value: {
						ownerItemId: forge.id,
						productionUid: U.line,
					},
				});
				const projection = yield* execution.readProjectionFx(null);
				const pinned = yield* execution.executeFx(
					{
						op: "board.read",
						payload: {},
					},
					admission,
					() => true,
				);
				expect(pinned).toStrictEqual({
					op: "board.read",
					value: {
						readSequence: projection?.throughSequence,
						value: {
							kind: "ready",
							board: projection?.view.board,
						},
					},
				});
				expect(
					projection?.view.board?.actors.find((actor) => actor.id === forge.id),
				).toMatchObject({
					running: true,
					progressRatio: 0,
				});
				expect(projection?.view.detail).toMatchObject({
					target: {
						kind: "live",
						itemId: forge.id,
					},
					lines: [
						{
							work: {
								status: "running",
							},
							inputs: [
								{
									paid: true,
								},
							],
						},
					],
				});
				if (projection !== null) execution.projectionPublishedFn(projection);
				const hold = yield* execution.executeFx(
					{
						op: "interaction.start",
						payload: {
							interactionId: 1,
							origin: {
								kind: "tool",
							},
							source: {
								itemId: forge.id,
								itemUid: forge.itemUid,
								location: {
									space: board.space,
									position: forge.position,
								},
							},
						},
					},
					admission,
					() => true,
				);
				expect(hold).toMatchObject({
					op: "interaction.start",
					value: {
						accepted: true,
					},
				});
				yield* execution.saveManualFx;
				const saved = writes.at(-1);
				if (saved === undefined) throw new Error("Native save produced no checkpoint.");
				expect(saved.capturedAtSequence).toBe(saved.checkpoint.sequence);
				expect(
					saved.checkpoint.state.items.every((item) => item.itemHoldId === undefined),
				).toBe(true);
				expect(saved.checkpoint.state.jobs).toHaveLength(1);
				expect((yield* execution.readProjectionFx(null))?.view.interaction).toMatchObject({
					state: "active",
					interactionId: 1,
				});
				rejectNextSave = true;
				expect(Exit.isFailure(yield* Effect.exit(execution.closeFx("flush")))).toBe(true);
				expect(execution.readSnapshotFn().sequence).toBeGreaterThanOrEqual(
					saved.checkpoint.sequence,
				);
				expect((yield* execution.readProjectionFx(null))?.view.interaction).toBeNull();
				yield* execution.closeFx("flush");
				expect(
					Exit.isFailure(
						yield* Effect.exit(
							execution.executeFx(
								{
									op: "board.read",
									payload: {},
								},
								admission,
								() => true,
							),
						),
					),
				).toBe(true);
				const restored = yield* factory({
					sessionId: "restored-native",
					open: {
						...open,
						initial: {
							kind: "restore",
							checkpoint: saved.checkpoint,
						},
					},
					isSavingEnabledFn: () => active,
					writeSaveFx,
				});
				expect(restored.readSnapshotFn().sequence).toBe(saved.checkpoint.sequence);
				yield* restored.saveManualFx;
				const restoredSave = writes.at(-1);
				expect(restoredSave?.checkpoint).toEqual(saved.checkpoint);
				const reference = yield* createTestEngineExecutionFx({
					sessionId: "reference-owner",
					open: {
						...open,
						initial: {
							kind: "restore",
							checkpoint: saved.checkpoint,
						},
						persistence: {
							kind: "none",
						},
					},
					isSavingEnabledFn: () => false,
					writeSaveFx,
				});
				const selection = {
					viewRevision: 1,
					boardObservationRevision: 1,
					detail: {
						watchId: 1,
						target: {
							kind: "instance" as const,
							itemId: forge.id,
						},
					},
				};
				restored.setSelectionFn(selection);
				reference.setSelectionFn(selection);
				expect((yield* restored.readProjectionFx(null))?.view).toEqual(
					(yield* reference.readProjectionFx(null))?.view,
				);
				yield* reference.closeFx("discard");
				yield* restored.closeFx("discard");
			}),
		),
	);
});
