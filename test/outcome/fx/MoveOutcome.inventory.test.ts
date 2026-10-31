import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect, Random } from "effect";
import { expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { tableFn } from "~test/outcome/fx/OutcomeSettlement.test/fixture";
import {
	config,
	output,
	setupFx,
	removeNewRoomOwnerFx,
} from "./MoveOutcome.inventory.test/fixture";
import { assertRuntimeFx } from "~/game-runtime/fx/assertRuntimeFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";

it.each([
	false,
	true,
])(
	"does not emit into an Inventory born and destroyed during nested Move (separate rolls: %s)",
	(separateRolls) => {
		const current = structuredClone(config);
		const set = current.items.source.merge![0].outcome![0];
		if (separateRolls) {
			const [reset, drop] = set.roll[0].outcome;
			set.roll = [
				{
					type: "guaranteed",
					outcome: [
						reset,
					],
				},
				{
					type: "guaranteed",
					outcome: [
						drop,
					],
				},
			];
		}
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* setupFx;
				yield* enqueueLineFx({
					ownerItemId: "moving",
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: "walk",
					}),
				});
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 100,
				});
				const transition = yield* (yield* CommittedTransitionsFx).read;
				yield* assertRuntimeFx({
					runtime: transition.runtime,
				});
				const state = StateSchema.parse(
					JSON.parse(
						JSON.stringify(
							fromRuntimeFn({
								runtime: transition.runtime,
							}),
						),
					),
				);
				const hydrated = yield* fromStateFx({
					state,
				});
				return {
					transition,
					hydrated,
				};
			}).pipe(
				useGameFx({
					config: current,
				}),
				Random.withSeed("new-room-destruction"),
			),
		);
		expect(result.transition.runtime.items).toEqual([]);
		expect(result.hydrated.items).toEqual([]);
		expect(result.transition.runtime.spaceUidByInstance).toEqual({
			[readSpaceInstanceIdFn({
				spaceUid: "cleared",
			})]: "cleared",
		});
		expect(result.transition.runtime.jobs).toEqual([]);
		expect(result.transition.runtime.jobQueue).toEqual([]);
		expect(result.transition.events.some((event) => event.type === "item:spawned")).toBe(false);
	},
);

it("uses live ownership without changing the pinned snapshot for nested outcome conditions", () => {
	const current = structuredClone(config);
	current.items.source.ruleSets.push({
		uid: "ruleset:target-close",
		title: "Target one tile away",
		rules: [
			{
				type: "illumination",
				min: 0,
				max: 0,
				not: false,
			},
			{
				type: "exists",
				query: {
					selector: {
						type: "item",
						itemUid: "target",
					},
					distance: "close",
				},
				not: false,
			},
		],
	});
	current.items.source.conditions.push({
		uid: "condition:target-close",
		title: "Target one tile away",
		ruleSets: [
			{
				ruleSetUid: "ruleset:target-close",
				not: false,
			},
		],
	});
	current.items.source.merge![0].outcome = tableFn([
		{
			...output,
			disable: "condition:target-close",
		},
	]);
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* setupFx;
			yield* enqueueLineFx({
				ownerItemId: "moving",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "walk",
				}),
			});
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const transition = yield* (yield* CommittedTransitionsFx).read;
			yield* assertRuntimeFx({
				runtime: transition.runtime,
			});
			return transition.runtime;
		}).pipe(
			useGameFx({
				config: current,
			}),
			Random.withSeed("pinned-rules"),
		),
	);
	// The target exists in the new room's ownership snapshot, but not in the
	// outer job's pinned rule snapshot. That must not newly activate the veto.
	expect(result.items.find((item) => item.item.uid === "output")?.location).toMatchObject({
		scope: "board",
		space: readSpaceInstanceIdFn({
			spaceUid: "room",
			ownerItemId: "portal",
		}),
	});
	expect(result.items.find((item) => item.id === "portal")?.inventories).toEqual({
		room: readSpaceInstanceIdFn({
			spaceUid: "room",
			ownerItemId: "portal",
		}),
	});
	expect(result.items.find((item) => item.id === "moving")?.location).toMatchObject({
		scope: "board",
		space: readSpaceInstanceIdFn({
			spaceUid: "room",
			ownerItemId: "portal",
		}),
	});
});

it("retains newborn room ownership from before target effects, not just from outcome application", () => {
	const current = structuredClone(config);
	current.spaces!.find((template) => template.uid === "room")!.board = [];
	current.items.source.merge![0] = {
		target: {
			type: "item",
			itemUid: "blocker",
		},
		action: "use",
		effect: "remove",
		outcome: tableFn([
			output,
		]),
	};
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* setupFx;
			const runtime = yield* removeNewRoomOwnerFx;
			yield* assertRuntimeFx({
				runtime,
			});
			return runtime;
		}).pipe(
			useGameFx({
				config: current,
			}),
		),
	);
	expect(result.items).toEqual([]);
	expect(result.spaceUidByInstance).toEqual({
		[readSpaceInstanceIdFn({
			spaceUid: "cleared",
		})]: "cleared",
	});
});
