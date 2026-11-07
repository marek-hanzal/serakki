import { Effect } from "effect";
import { expect, it } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { createGameWorkerServerFixtureFx } from "~test/game-worker/support/createGameWorkerServerFixtureFx";
import { createLineRuntimeAdmissionConfigFx } from "~test/production-job/fx/LineRuntimeAdmission.test/fixture";

it("keeps live Available rejection recoverable and opens Detail until admission recovers", async () => {
	const source = await Effect.runPromise(createLineRuntimeAdmissionConfigFx());
	const owner = source.items.owner;
	if (owner?.production === undefined) throw new Error("Missing Production owner.");
	const config = GameConfigSchema.parse({
		...source,
		items: {
			...source.items,
			owner: {
				...owner,
				ui: "production",
				trigger: "default-production",
				production: {
					...owner.production,
					defaultLineUid: "line:bounded",
				},
			},
		},
	});
	const fixture = await Effect.runPromise(createGameWorkerServerFixtureFx());
	try {
		await fixture.openFn({
			config,
		});
		await fixture.requestFn({
			op: "session.activate",
			payload: {},
		});
		await fixture.requestFn({
			op: "cheat.spawnItem",
			payload: {
				itemUid: "modifier",
			},
		});
		const before = await fixture.requestFn({
			op: "board.read",
			payload: {},
		});
		if (before.op !== "board.read" || before.value.value.kind !== "ready")
			throw new Error("Missing Board.");
		const board = before.value.value.board;
		const actor = board.actors.find(({ itemUid }) => itemUid === "owner");
		if (actor === undefined) throw new Error("Missing Board owner.");
		const boardOrigin = {
			kind: "board",
			boardEpoch: board.boardEpoch,
		} as const;
		const executionUid = readItemLineUseUidFn({
			type: "production",
			uid: "line:bounded",
		});
		for (const origin of [
			{
				kind: "tool",
			} as const,
			boardOrigin,
		]) {
			await expect(
				fixture.requestFn({
					op: "production.enqueue",
					payload: {
						origin,
						ownerItemId: actor.id,
						selection: {
							kind: "execution",
							executionUid,
						},
					},
				}),
			).rejects.toMatchObject(
				origin.kind === "tool"
					? {
							code: "admission-rejected",
							domainTag: "LineRunUnavailableError",
						}
					: {
							code: "control-unavailable",
						},
			);
		}
		for (const intent of [
			"primary",
			"fill-queue",
		] as const) {
			await expect(
				fixture.requestFn({
					op: "item.activate",
					payload: {
						origin: boardOrigin,
						intent,
						item: {
							itemId: actor.id,
							itemUid: actor.itemUid,
							location: {
								scope: "board",
								space: board.space,
								position: actor.position,
							},
						},
					},
				}),
			).resolves.toEqual({
				op: "item.activate",
				value: "open-detail",
			});
		}
		const after = await fixture.requestFn({
			op: "board.read",
			payload: {},
		});
		expect(after).toEqual(before);
		expect(
			fixture.messages.filter((message) => message.kind === "status").at(-1),
		).toMatchObject({
			control: {
				lifecycle: "active",
			},
		});
		// The modifier expires after two steps; the same Worker must still accept new work.
		await fixture.requestFn({
			op: "simulation.advance",
			payload: {
				steps: 2,
			},
		});
		await expect(
			fixture.requestFn({
				op: "production.enqueue",
				payload: {
					origin: {
						kind: "tool",
					},
					ownerItemId: actor.id,
					selection: {
						kind: "execution",
						executionUid,
					},
				},
			}),
		).resolves.toMatchObject({
			op: "production.enqueue",
			value: {
				ownerItemId: actor.id,
				executionUid,
			},
		});
	} finally {
		await fixture.disposeFn();
	}
});
