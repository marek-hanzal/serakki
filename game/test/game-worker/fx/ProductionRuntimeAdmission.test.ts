import { TestEngineImageLayer } from "~test/support/layer/TestEngineImageLayer";
import { compileGameConfigFn } from "~/game-config/fn/compileGameConfigFn";
import { Effect } from "effect";
import { match, P } from "ts-pattern";
import { expect, it } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import { createGameWorkerServerFixtureFx } from "~test/game-worker/support/createGameWorkerServerFixtureFx";
import {
	createLineRuntimeAdmissionConfigFx,
	LineRuntimeAdmissionTestUids as U,
} from "~test/production-job/fx/LineRuntimeAdmission.test/fixture";

type View = Extract<
	GameWorkerProtocolSchema.Type,
	{
		kind: "view";
	}
>;

it("keeps live Available rejection recoverable and opens Detail until admission recovers", async () => {
	const source = await Effect.runPromise(
		createLineRuntimeAdmissionConfigFx().pipe(Effect.provide(TestEngineImageLayer)),
	);
	const owner = source.items[U.owner];
	if (owner?.production === undefined) throw new Error("Missing Production owner.");
	const config = GameConfigSchema.parse({
		...source,
		items: {
			...source.items,
			[U.owner]: {
				...owner,
				ui: "production",
				trigger: "action",
				production: {
					...owner.production,
				},
			},
		},
	});
	const fixture = await Effect.runPromise(createGameWorkerServerFixtureFx());
	try {
		await fixture.openFn({
			config: compileGameConfigFn(config),
		});
		await fixture.requestFn({
			op: "session.activate",
			payload: {},
		});
		await fixture.requestFn({
			op: "cheat.spawnItem",
			payload: {
				itemUid: U.modifier,
			},
		});
		await fixture.requestFn({
			op: "cheat.spawnItem",
			payload: {
				itemUid: U.water,
			},
		});
		const before = await fixture.requestFn({
			op: "board.read",
			payload: {},
		});
		if (before.op !== "board.read" || before.value.value.kind !== "ready")
			throw new Error("Missing Board.");
		const board = before.value.value.board;
		const actor = board.actors.find(({ itemUid }) => itemUid === U.owner);
		if (actor === undefined) throw new Error("Missing Board owner.");
		const material = board.actors.find(({ itemUid }) => itemUid === U.water);
		if (material === undefined) throw new Error("Missing Board material.");
		await fixture.requestFn({
			op: "view.set",
			payload: {
				viewRevision: 1,
				boardObservationRevision: 1,
				detail: null,
			},
		});
		const { frame: observed } = await fixture.waitFn(
			(message): message is View =>
				message.kind === "view" && message.frame.viewRevision === 1,
		);
		const observedBoard = match(observed)
			.with(
				{
					mode: "snapshot",
				},
				({ board }) => board,
			)
			.with(
				{
					board: {
						kind: "replace",
						value: P.select(),
					},
				},
				(board) => board,
			)
			.otherwise(() => null);
		expect(observedBoard?.actors).toContainEqual(material);
		const boardOrigin = {
			kind: "board",
			boardEpoch: board.boardEpoch,
		} as const;
		const productionUid = U.line;
		for (const origin of [
			{
				kind: "tool",
			} as const,
			boardOrigin,
		]) {
			await expect(
				fixture.requestFn({
					op: "production.start",
					payload:
						origin.kind === "tool"
							? {
									origin,
									ownerItemId: actor.id,
									productionUid,
								}
							: {
									origin,
									ownerItemId: actor.id,
									ownerIdentity: {
										itemUid: actor.itemUid,
										location: {
											space: board.space,
											position: actor.position,
										},
									},
									productionUid,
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
		await expect(
			fixture.requestFn({
				op: "item.activate",
				payload: {
					origin: boardOrigin,
					item: {
						itemId: actor.id,
						itemUid: actor.itemUid,
						location: {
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
		const after = await fixture.requestFn({
			op: "board.read",
			payload: {},
		});
		expect(after).toEqual(before);
		expect(
			fixture.messages.some(
				(message) =>
					message.kind === "view" &&
					message.frame.hints.some(({ kind }) => kind === "material-consumed"),
			),
		).toBe(false);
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
				op: "production.start",
				payload: {
					origin: {
						kind: "tool",
					},
					ownerItemId: actor.id,
					productionUid,
				},
			}),
		).resolves.toMatchObject({
			op: "production.start",
			value: {
				ownerItemId: actor.id,
				productionUid,
			},
		});
		const { frame: paid } = await fixture.waitFn(
			(message): message is View =>
				message.kind === "view" &&
				message.frame.mode === "update" &&
				message.frame.board?.kind === "patch" &&
				message.frame.board.actors?.remove.includes(material.id) === true,
		);
		expect(paid.hints.filter(({ kind }) => kind === "material-consumed")).toEqual([
			{
				kind: "material-consumed",
				sequence: paid.throughSequence,
				space: board.space,
				sourceItemId: material.id,
				ownerItemId: actor.id,
			},
		]);
	} finally {
		await fixture.disposeFn();
	}
});
