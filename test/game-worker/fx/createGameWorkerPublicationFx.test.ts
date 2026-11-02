import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { createGameWorkerServerFixtureFx } from "~test/game-worker/support/createGameWorkerServerFixtureFx";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";

type View = Extract<
	GameWorkerProtocolSchema.Type,
	{
		kind: "view";
	}
>;
describe("Worker publication credit", () => {
	it("coalesces simulation, preserves terminal Detail, and resync retires a bad frame without accepting its late ACK", async () => {
		const fixture = await Effect.runPromise(
			createGameWorkerServerFixtureFx({
				autoAck: false,
			}),
		);
		const acknowledgeFn = (id: number) =>
			fixture.receiveFn({
				...fixture.header,
				kind: "view-ack",
				publicationId: id,
			});
		const nextViewFn = (id: number) =>
			fixture.waitFn(
				(message): message is View =>
					message.kind === "view" && message.frame.publicationId > id,
			);
		try {
			await fixture.openFn();
			await fixture.requestFn({
				op: "session.activate",
				payload: {},
			});
			const first = await nextViewFn(0);
			const spawned = await fixture.requestFn({
				op: "cheat.spawnItem",
				payload: {
					itemUid: "water",
				},
			});
			if (spawned.op !== "cheat.spawnItem") throw new Error("Unexpected spawn reply.");
			await fixture.requestFn({
				op: "view.set",
				payload: {
					viewRevision: 1,
					board: true,
					detail: {
						watchId: 1,
						target: {
							kind: "instance",
							itemId: spawned.value.itemId,
						},
					},
				},
			});
			acknowledgeFn(first.frame.publicationId);
			const selected = await nextViewFn(first.frame.publicationId);
			expect(selected.frame).toMatchObject({
				viewRevision: 1,
				detail: {
					target: {
						kind: "live",
						itemId: spawned.value.itemId,
					},
				},
			});
			const advancedId = fixture.sendFn({
				op: "simulation.advance",
				payload: {
					steps: 6000,
				},
			});
			const advanced = await fixture.replyFn(advancedId);
			expect(advanced.outcome).toMatchObject({
				kind: "ok",
				result: {
					value: {
						steps: 6000,
						simulatedMs: 600000,
					},
				},
			});
			await fixture.requestFn({
				op: "cheat.removeItem",
				payload: {
					itemId: spawned.value.itemId,
					revision: spawned.value.revision,
				},
			});
			await fixture.requestFn({
				op: "game.setSimpleMode",
				payload: {
					enabled: true,
				},
			});
			const read = await fixture.requestFn({
				op: "studio.instances",
				payload: {
					itemIds: [
						spawned.value.itemId,
					],
				},
			});
			expect(read).toMatchObject({
				op: "studio.instances",
				value: {
					value: {
						missingItemIds: [
							spawned.value.itemId,
						],
					},
				},
			});
			expect(fixture.messages.filter((message) => message.kind === "view")).toHaveLength(2);
			acknowledgeFn(selected.frame.publicationId);
			const terminal = await nextViewFn(selected.frame.publicationId);
			expect(terminal.frame).toMatchObject({
				mode: "update",
				basePublicationId: selected.frame.publicationId,
				simulationStep: 6000,
				detail: {
					target: {
						kind: "removed",
						itemId: spawned.value.itemId,
					},
				},
			});
			expect(terminal.frame.throughSequence).toBeGreaterThanOrEqual(
				advanced.settledThroughSequence,
			);
			fixture.receiveFn({
				...fixture.header,
				kind: "view-resync",
				failedPublicationId: terminal.frame.publicationId,
			});
			acknowledgeFn(selected.frame.publicationId);
			const resynced = await nextViewFn(terminal.frame.publicationId);
			expect(resynced.frame).toMatchObject({
				mode: "snapshot",
				presentation: "reset",
				simulationStep: 6000,
				hints: [],
				detail: {
					target: {
						kind: "removed",
						itemId: spawned.value.itemId,
					},
				},
			});
			acknowledgeFn(terminal.frame.publicationId);
			await fixture.requestFn({
				op: "game.setSimpleMode",
				payload: {
					enabled: false,
				},
			});
			await fixture.requestFn({
				op: "board.read",
				payload: {},
			});
			expect(fixture.messages.filter((message) => message.kind === "view")).toHaveLength(4);
			acknowledgeFn(resynced.frame.publicationId);
			const final = await nextViewFn(resynced.frame.publicationId);
			expect(final.frame).toMatchObject({
				mode: "update",
				basePublicationId: resynced.frame.publicationId,
				session: {
					simpleMode: false,
				},
			});
			const times = fixture.messages.flatMap((message, index) =>
				message.kind === "view"
					? [
							fixture.sentAt[index],
						]
					: [],
			);
			for (let index = 1; index < times.length; index += 1)
				expect(times[index] - times[index - 1]).toBeGreaterThanOrEqual(32);
		} finally {
			await fixture.disposeFn();
		}
	});
});
