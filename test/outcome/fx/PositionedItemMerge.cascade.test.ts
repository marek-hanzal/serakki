import { constantOutcomeConditions } from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Deferred, Effect, Fiber } from "effect";
import { expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { MergeRuntimeFx } from "~/item-merge/context/MergeRuntimeFx";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import {
	configFn,
	dropFn,
	applyFx,
	spawnFx,
	replaceRule,
	tableFn,
} from "./PositionedItemMerge.test/fixture";

const cascadeConfigFn = (moves = false) =>
	configFn(
		{
			rule: {
				uid: "merge:8886305aeb84afdc45140888",
				on: "dragged" as const,
				first: "dragged",
				target:
					replaceRule.rule.on === "dragged"
						? replaceRule.rule.target
						: {
								type: "item",
								itemUid: "target",
							},
				dragged: [
					{
						lineUid: "merge-line:8886305aeb84afdc45140888:dragged",
						weight: 1,
					},
				],
				receiver: [
					{
						lineUid: "merge-line:8886305aeb84afdc45140888:target",
						weight: 1,
					},
				],
			},
			lines: [
				{
					uid: "merge-line:8886305aeb84afdc45140888:dragged",
					title: "dragged Merge",
					enable: "condition:always",
					disable: "condition:never",
					input: [],
					outcome: [
						{
							weight: 1,
							enable: "condition:always",
							disable: "condition:never",
							roll: [
								{
									type: "guaranteed",
									outcome: [
										{
											type: "remove",
											enable: "condition:always",
											disable: "condition:never",
										},
										...(moves
											? [
													{
														type: "move",
														distance: "close",
														...constantOutcomeConditions,
													} satisfies OutcomeSchema.Type,
												]
											: []),
									],
								},
							],
						},
					],
				},
				{
					uid: "merge-line:8886305aeb84afdc45140888:target",
					title: "target Merge",
					enable: "condition:always",
					disable: "condition:never",
					input: [],
					outcome: tableFn([
						dropFn(),
						{
							type: "space",
							space: {
								type: "space",
								spaceUid: "room-7",
							},
							...constantOutcomeConditions,
						},
					]),
				},
			],
		},
		3,
	);

it.each([
	false,
	true,
])(
	"bounds fresh-identity recursion with shared Move allowance=%s and fresh retry budgets",
	async (moves) => {
		const result = await Effect.runPromise(
			Effect.gen(function* () {
				yield* spawnFx("target", "target", 1);
				const store = yield* CommittedTransitionsFx;
				const before = yield* store.read;
				const rejected = yield* applyFx([
					dropFn(),
					{
						...dropFn(9),
						position: undefined,
					},
				]).pipe(Effect.result);
				expect(rejected).toMatchObject({
					_tag: "Failure",
					failure: {
						_tag: "PlacementUnavailableError",
					},
				});
				expect(yield* store.read).toBe(before);
				yield* applyFx();
				const first = yield* store.read;
				yield* applyFx();
				return {
					first,
					second: yield* store.read,
				};
			}).pipe(
				useGameFx({
					config: cascadeConfigFn(moves),
				}),
				Effect.timeout(5000),
			),
		);
		for (const transition of [
			result.first,
			result.second,
		]) {
			expect(transition.events.filter((event) => event.type === "item:merged")).toHaveLength(
				moves ? 64 : 128,
			);
			expect(transition.runtime.currentSpace).toBe(
				readSpaceInstanceIdFn({
					spaceUid: "room-7",
				}),
			);
		}
		expect(result.first.runtime.items).toHaveLength(2);
		expect(result.second.runtime.items).toHaveLength(3);
	},
);

it("discards placement, merge facts and partially spent cascade allowance on interruption", async () => {
	const result = await Effect.runPromise(
		Effect.gen(function* () {
			yield* spawnFx("target", "target", 1);
			const store = yield* CommittedTransitionsFx;
			const before = yield* store.read;
			const merge = yield* MergeRuntimeFx;
			const entered = yield* Deferred.make<void>();
			const resume = yield* Deferred.make<void>();
			let calls = 0;
			const blocked = yield* applyFx().pipe(
				Effect.provideService(MergeRuntimeFx, {
					applyFx: (props) =>
						Effect.gen(function* () {
							calls += 1;
							if (calls === 3) {
								yield* Deferred.succeed(entered, undefined);
								yield* Deferred.await(resume);
							}
							return yield* merge.applyFx(props);
						}),
				}),
				Effect.forkChild,
			);
			yield* Deferred.await(entered);
			expect(yield* store.read).toBe(before);
			yield* Fiber.interrupt(blocked);
			expect(yield* store.read).toBe(before);
			yield* applyFx();
			return yield* store.read;
		}).pipe(
			useGameFx({
				config: cascadeConfigFn(),
			}),
			Effect.timeout(5000),
		),
	);
	expect(result.events.filter((event) => event.type === "item:merged")).toHaveLength(128);
});
