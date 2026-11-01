import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect, Result } from "effect";
import { expect, it } from "vitest";
import { resetSpaceFx } from "~/space/fx/resetSpaceFx";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { startFx } from "~/game-start/fx/startFx";
import { startTestConfig } from "~test/game-start/support/startTestConfig";
import { useGameFx } from "~test/support/useGameFx";

it("reapplying the same template replaces identities in one committed current-space reset", () => {
	const result = Effect.runSync(
		Effect.gen(function* () {
			const before = yield* startFx();
			const transitions = yield* RuntimeStoreFx;
			const started = yield* transitions.read;
			const next = yield* resetSpaceFx({
				spaceUid: "start",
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
		space: readSpaceInstanceIdFn({
			spaceUid: "start",
		}),
		spaceUid: "start",
	};
	expect(result.started.events).toEqual([
		applied,
	]);
	expect(result.committed.events.filter((event) => event.type === "space:reset")).toEqual([
		applied,
	]);
	expect(result.committed.sequence).toBe(result.started.sequence + 1);
	expect(result.next.items).toHaveLength(1);
	expect(result.next.items[0]?.id).not.toBe(result.before.items[0]?.id);
	expect(result.next.items[0]?.location).toEqual(result.before.items[0]?.location);
	expect(result.next.spaceUidByInstance).toEqual({
		[readSpaceInstanceIdFn({
			spaceUid: "start",
		})]: "start",
	});
});

it("rejects missing spaces and failed replacement items without clearing the original board", () => {
	const config = {
		...startTestConfig,
		spaces: [
			...startTestConfig.spaces!,
			{
				ruleSets: [],
				conditions: [],
				lines: [],
				atmosphereUid: "atmosphere:default",
				uid: "broken",
				mask: [],
				title: "Broken",
				width: 2,
				height: 2,
				board: [
					{
						itemUid: "log",
						x: 0,
						y: 0,
					},
					{
						itemUid: "missing",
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
					spaceUid: "missing",
				}),
			);
			const broken = yield* Effect.result(
				resetSpaceFx({
					spaceUid: "broken",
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
