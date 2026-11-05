import { constantOutcomeConditions } from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Deferred, Effect, Fiber } from "effect";
import { expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { InteractionRuntimeFx } from "~/item-apply-receive/context/InteractionRuntimeFx";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import {
	configFn,
	dropFn,
	applyFx,
	spawnFx,
	replaceRule,
	tableFn,
} from "./PositionedItemInteraction.test/fixture";

const cascadeConfigFn = (moves = false) =>
	configFn(
		{
			rule: {
				uid: "interaction:8886305aeb84afdc45140888",
				on: "apply" as const,
				selector: replaceRule.rule.selector,
				dragged: [
					{
						lineUid: "interaction-line:8886305aeb84afdc45140888:dragged",
						weight: 1,
					},
				],
				receiver: [
					{
						lineUid: "interaction-line:8886305aeb84afdc45140888:target",
						weight: 1,
					},
				],
			},
			lines: [
				{
					uid: "interaction-line:8886305aeb84afdc45140888:dragged",
					title: "dragged Apply/Receive",
					enable: "condition:always",
					disable: "condition:never",
					input: [],
					outcome: {
						type: "roll-set",
						sets: [
							{
								type: "roll",
								weight: 1,
								enable: "condition:always",
								disable: "condition:never",
								roll: [
									{
										chance: 1,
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
				},
				{
					uid: "interaction-line:8886305aeb84afdc45140888:target",
					title: "target Apply/Receive",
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
	"bounds fresh-identity recursion with retired Self Move=%s and fresh retry budgets",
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
		// A Move on retired Self is non-admission and spends none of the shared allowance.
		for (const transition of [
			result.first,
			result.second,
		]) {
			expect(
				transition.events.filter((event) => event.type === "item:interacted"),
			).toHaveLength(128);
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

it("discards placement, interaction facts and partially spent cascade allowance on interruption", async () => {
	const result = await Effect.runPromise(
		Effect.gen(function* () {
			yield* spawnFx("target", "target", 1);
			const store = yield* CommittedTransitionsFx;
			const before = yield* store.read;
			const interaction = yield* InteractionRuntimeFx;
			const entered = yield* Deferred.make<void>();
			const resume = yield* Deferred.make<void>();
			let calls = 0;
			const blocked = yield* applyFx().pipe(
				Effect.provideService(InteractionRuntimeFx, {
					applyFx: (props) =>
						Effect.gen(function* () {
							calls += 1;
							if (calls === 3) {
								yield* Deferred.succeed(entered, undefined);
								yield* Deferred.await(resume);
							}
							return yield* interaction.applyFx(props);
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
	expect(result.events.filter((event) => event.type === "item:interacted")).toHaveLength(128);
});
