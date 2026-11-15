import { Effect, Result } from "effect";
import { expect, it } from "vitest";
import { resetSpaceFx } from "~/space/fx/resetSpaceFx";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { startFx } from "~/game-start/fx/startFx";
import { startTestConfig, StartTestUids as U } from "~test/game-start/support/startTestConfig";
import { useGameFx } from "~test/support/useGameFx";

it("reapplying the same template replaces identities in one committed current-space reset", () => {
	const result = Effect.runSync(
		Effect.gen(function* () {
			const before = yield* startFx();
			const transitions = yield* RuntimeStoreFx;
			const started = yield* transitions.read;
			const next = yield* resetSpaceFx({
				spaceUid: U.start,
			});
			const store = yield* RuntimeFx;
			return {
				before,
				next,
				stored: yield* store.read,
				started,
				committed: yield* transitions.read,
			};
		}).pipe(
			useGameFx({
				config: startTestConfig,
			}),
		),
	);
	expect(result.stored).toBe(result.next);
	const applied = {
		type: "space:reset",
		space: result.before.currentSpace,
		spaceUid: U.start,
	};
	expect(result.started.events).toEqual([
		applied,
		{
			type: "current-space:changed",
			previousSpace: 0,
			currentSpace: result.before.currentSpace,
		},
	]);
	expect(result.committed.events.filter((event) => event.type === "space:reset")).toEqual([
		applied,
	]);
	expect(result.committed.sequence).toBe(result.started.sequence + 1);
	expect(result.next.items).toHaveLength(1);
	expect(result.next.items[0]?.id).not.toBe(result.before.items[0]?.id);
	expect(result.next.items[0]?.location).toEqual(result.before.items[0]?.location);
	expect(result.next.spaces).toEqual(result.before.spaces);
});

it("rejects missing spaces and failed replacement items without clearing the original board", () => {
	const config = {
		...startTestConfig,
		spaces: [
			...startTestConfig.spaces!,
			{
				atmosphereUid: U.atmosphere,
				uid: 26,
				mask: [],
				title: "Broken",
				width: 2,
				height: 2,
				board: [
					{
						itemUid: U.log,
						x: 0,
						y: 0,
					},
					{
						itemUid: U.missingItem,
						x: 1,
						y: 0,
					},
				],
			},
		],
	};
	const result = Effect.runSync(
		Effect.gen(function* () {
			const before = yield* startFx();
			const missing = yield* Effect.result(
				resetSpaceFx({
					spaceUid: U.missingSpace,
				}),
			);
			const broken = yield* Effect.result(
				resetSpaceFx({
					spaceUid: 26,
				}),
			);
			const store = yield* RuntimeFx;
			return {
				before,
				missing,
				broken,
				after: yield* store.read,
			};
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
	expect(Result.isFailure(result.missing)).toBe(true);
	expect(Result.isFailure(result.broken)).toBe(true);
	expect(result.after).toBe(result.before);
});
