import { Effect } from "effect";
import { expect, it } from "@effect/vitest";
import {
	createStartedEngineFixtureFx,
	restoreEngineFixtureFx,
} from "~test/engine-worker/support/createEngineFixtureFx";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import { Skb3 } from "~/engine-worker/constant/Skb3";
import {
	BoundsUids,
	cellFn,
	createCheckpointFn,
	homeSpace,
	jobConfig,
	maxItemUid,
	maxUidConfig,
	ownerItemId,
	wideSpace,
} from "./runtimeIdentityBounds.test/fixture";

it.effect("resolves the maximum 32-bit Item UID exactly beside an ordinary Item UID", () =>
	Effect.gen(function* () {
		const fixture = yield* createStartedEngineFixtureFx({
			config: maxUidConfig,
		});
		const { currentSpace, items } = fixture.readCheckpointFn().state;
		expect(
			items.map(({ itemUid, location }) => [
				itemUid,
				location,
			]),
		).toEqual([
			[
				1,
				cellFn(currentSpace, 0),
			],
			[
				maxItemUid,
				cellFn(currentSpace, 1),
			],
		]);
		expect(
			fixture.commandFn({
				op: "cheat.spawnItem",
				payload: {
					itemUid: maxItemUid,
					origin: cellFn(currentSpace, 2),
				},
			}).outcome,
		).toMatchObject({
			kind: "ok",
			result: {
				itemUid: maxItemUid,
				location: cellFn(currentSpace, 2),
			},
		});
		const spawned = fixture
			.readCheckpointFn()
			.state.items.filter(({ itemUid }) => itemUid === maxItemUid);
		expect(spawned).toHaveLength(2);
		expect(
			fixture.binding.decodeFn(
				fixture.engine.query(
					fixture.binding.encodeFn({
						op: Skb3.Query["studio.instances"],
						payload: {
							itemUid: maxItemUid,
						},
					}),
				),
			),
		).toMatchObject({
			value: {
				instances: spawned.map(({ id }) => ({
					itemId: id,
					itemUid: maxItemUid,
				})),
				missingItemIds: [],
			},
		});
	}),
);

it.effect("issues the final safe runtime identity once and keeps wide Space identities exact", () =>
	Effect.gen(function* () {
		const last = createCheckpointFn(Number.MAX_SAFE_INTEGER - 1);
		const final = yield* restoreEngineFixtureFx(jobConfig, last);
		expect(final.readCheckpointFn()).toEqual({
			...last,
			state: {
				...last.state,
				entrySeen: false,
			},
		});
		expect(final.startLineFn(ownerItemId, BoundsUids.line)).toMatchObject({
			identityCursor: Number.MAX_SAFE_INTEGER,
			outcome: {
				kind: "ok",
				result: {
					id: Number.MAX_SAFE_INTEGER,
					ownerItemId,
				},
			},
		});
		expect(final.readCheckpointFn()).toMatchObject({
			identityCursor: Number.MAX_SAFE_INTEGER,
			state: {
				items: last.state.items,
				jobs: [
					{
						id: Number.MAX_SAFE_INTEGER,
						ownerItemId,
					},
				],
			},
		});

		const exhausted = yield* restoreEngineFixtureFx(
			jobConfig,
			createCheckpointFn(Number.MAX_SAFE_INTEGER),
		);
		const before = exhausted.readCheckpointFn();
		expect(exhausted.startLineFn(ownerItemId, BoundsUids.line)).toEqual({
			sequence: before.sequence,
			identityCursor: Number.MAX_SAFE_INTEGER,
			events: [],
			outcome: {
				kind: "error",
				error: {
					code: EngineErrorCode.InvalidRuntime,
				},
			},
		});
		expect(exhausted.readCheckpointFn()).toEqual(before);
		// Navigation issues no identity, so the exhausted world still reaches the wide Space.
		expect(
			exhausted.commandFn({
				op: "studio.showSpace",
				payload: {
					space: wideSpace,
				},
			}).outcome.kind,
		).toBe("ok");
		expect(exhausted.readCheckpointFn()).toEqual({
			...before,
			sequence: before.sequence + 1,
			state: {
				...before.state,
				currentSpace: wideSpace,
				previousSpace: homeSpace,
			},
		});
	}),
);
