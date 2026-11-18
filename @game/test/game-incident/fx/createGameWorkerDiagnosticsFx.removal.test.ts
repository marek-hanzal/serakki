import { Effect } from "effect";
import { expect, it } from "vitest";
import { DiagnosticRecordSchema } from "~/application-diagnostics/schema/DiagnosticRecordSchema";
import { createSessionConfigFn } from "~test/game-session/fx/createGameSession.test/fixture";
import { createDiagnosticExecutionFx } from "./createGameWorkerDiagnosticsFx.test/fixture";

it("logs every committed Job abort beyond the history cap with owner and reason", async () => {
	const config = createSessionConfigFn(1000);
	config.spaces[0]!.width = 18;
	config.spaces[0]!.height = 6;
	config.spaces[0]!.board = Array.from(
		{
			length: 102,
		},
		(_, index) => ({
			itemUid: 1,
			x: index % 17,
			y: Math.floor(index / 17),
		}),
	);
	config.spaces[0]!.board.push({
		itemUid: 2,
		x: 17,
		y: 0,
	});
	config.items[2]!.ui = "production";
	config.items[2]!.production = {
		lines: [
			{
				uid: 31,
				title: "Consume paid owners",
				runtimeMs: 1000,
				ui: "default",
				input: [
					{
						type: "materials",
						query: {
							distance: "far",
							selector: {
								type: "item",
								itemUid: 1,
							},
						},
						quantity: 102,
					},
				],
				outcome: {
					type: "sequence",
					outcome: [],
				},
			},
		],
	};
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const fixture = yield* createDiagnosticExecutionFx({
					config,
					sessionId: "removal:test",
				});
				const initial = yield* fixture.checkpointFx;
				expect((yield* fixture.captureFx).records).toEqual([]);
				for (const owner of initial.state.items.filter(({ itemUid }) => itemUid === 1))
					yield* fixture.commandFx({
						op: "production.start",
						payload: {
							origin: {
								kind: "tool",
							},
							ownerItemId: owner.id,
							productionUid: 30,
						},
					});
				const started = yield* fixture.checkpointFx;
				const cancelled = started.state.jobs.find(
					({ ownerItemId }) => ownerItemId === initial.state.items[0]!.id,
				)!;
				yield* fixture.commandFx({
					op: "production.cancelJob",
					payload: {
						origin: {
							kind: "tool",
						},
						ownerItemId: cancelled.ownerItemId,
						jobId: cancelled.id,
					},
				});
				const cancelledAt = (yield* fixture.checkpointFx).sequence;
				yield* fixture.commandFx({
					op: "production.start",
					payload: {
						origin: {
							kind: "tool",
						},
						ownerItemId: cancelled.ownerItemId,
						productionUid: 30,
					},
				});
				const beforePayment = yield* fixture.checkpointFx;
				expect(beforePayment.state.jobs).toHaveLength(102);
				const consumer = initial.state.items.find(({ itemUid }) => itemUid === 2)!;
				yield* fixture.commandFx({
					op: "production.start",
					payload: {
						origin: {
							kind: "tool",
						},
						ownerItemId: consumer.id,
						productionUid: 31,
					},
				});
				const after = yield* fixture.execution.captureDiagnosticsFx;
				expect(after.checkpoint.state.jobs).toEqual([
					expect.objectContaining({
						ownerItemId: consumer.id,
						productionUid: 31,
					}),
				]);
				expect(after.checkpoint.state.items).toEqual([
					consumer,
				]);
				const capture = yield* fixture.captureFx;
				const audit = capture.records
					.map((record) => DiagnosticRecordSchema.parse(record))
					.filter(({ category }) => category[1] === "removal");
				expect(audit).toHaveLength(103);
				expect(audit[0]).toMatchObject({
					event: "job:aborted",
					sessionId: "removal:test",
					data: {
						sequence: cancelledAt,
						jobId: cancelled.id,
						ownerItemId: cancelled.ownerItemId,
						itemUid: 1,
						productionUid: 30,
						reason: "player-cancelled",
					},
				});
				// Full audit retention is independent of the material selector's payment order.
				expect(audit.slice(1)).toEqual(
					expect.arrayContaining(
						beforePayment.state.jobs.map((job) =>
							expect.objectContaining({
								event: "job:aborted",
								sessionId: "removal:test",
								data: expect.objectContaining({
									sequence: after.checkpoint.sequence,
									jobId: job.id,
									ownerItemId: job.ownerItemId,
									itemUid: 1,
									productionUid: 30,
									reason: "owner-removed",
								}),
							}),
						),
					),
				);
				expect(after.history.entries.at(-1)?.events).toHaveLength(100);
				expect(after.history.entries.at(-1)?.truncated).toBe(true);
				for (const detail of [
					"job:aborted",
					"ownerItemId",
					"itemUid",
					"jobId",
					"productionUid",
					"owner-removed",
				])
					expect(capture.text.history).toContain(detail);
				// Cold reads own their audit values independently of later admitted commands.
				const retained = structuredClone(audit);
				yield* fixture.commandFx({
					op: "game.acknowledgeEntry",
					payload: {},
				});
				expect(audit).toEqual(retained);
			}),
		),
	);
});
