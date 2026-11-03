import { Effect } from "effect";
import { expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { createInteractionTestConfig } from "~test/item-apply-receive/support/createInteractionTestConfig";
import { constantLineConditions } from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import { applyReceiveItemsFx } from "~/item-apply-receive/fx/applyReceiveItemsFx";
import { LineSchema } from "~/production-line/schema/LineSchema";

it.each([
	"apply",
	"receive",
] as const)(
	"rolls back when the %s owner consumes the other mandatory subject before application",
	(on) => {
		const first = on === "apply" ? "dragged" : "target";
		const config = createInteractionTestConfig({
			rule: {
				uid: "required-subjects",
				on,
				selector: {
					type: "item",
					itemUid: on === "apply" ? "target" : "source",
				},
				dragged: [
					{
						lineUid: "dragged",
						weight: 1,
					},
				],
				receiver: [
					{
						lineUid: "target",
						weight: 1,
					},
				],
			},
			lines: (
				[
					"dragged",
					"target",
				] as const
			).map((branch) =>
				LineSchema.parse({
					uid: branch,
					title: branch,
					...constantLineConditions,
					input:
						branch === first
							? [
									{
										type: "materials",
										mode: "consume",
										quantity: 1,
										query: {
											selector: {
												type: "item",
												itemUid: branch === "dragged" ? "target" : "source",
											},
											distance: "far",
										},
									},
								]
							: [],
				}),
			),
		});
		if (on === "receive") {
			config.items.target.interactions = config.items.source.interactions;
			config.items.target.lines = config.items.source.lines;
			delete config.items.source.interactions;
			config.items.source.lines = [];
		}
		const result = Effect.runSync(
			Effect.gen(function* () {
				for (const [id, x] of [
					[
						"source",
						0,
					],
					[
						"target",
						1,
					],
				] as const)
					yield* spawnItemFx({
						id,
						itemUid: id,
						location: {
							scope: "board",
							space: readSpaceInstanceIdFn({
								spaceUid: "home",
							}),
							position: {
								x,
								y: 0,
							},
						},
					});
				const store = yield* CommittedTransitionsFx;
				const before = yield* store.read;
				const source = before.runtime.items.find(({ id }) => id === "source");
				const target = before.runtime.items.find(({ id }) => id === "target");
				if (source === undefined || target === undefined)
					return yield* Effect.die("Missing subjects");
				const attempt = yield* applyReceiveItemsFx({
					sourceItemId: source.id,
					sourceRevision: source.revision,
					targetItemId: target.id,
					targetRevision: target.revision,
				}).pipe(Effect.result);
				const after = yield* store.read;
				const state = StateSchema.parse(
					JSON.parse(
						JSON.stringify(
							fromRuntimeFn({
								runtime: after.runtime,
							}),
						),
					),
				);
				return {
					before,
					after,
					attempt,
					hydrated: yield* fromStateFx({
						state,
					}),
				};
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
		expect(result.attempt).toMatchObject({
			_tag: "Failure",
			failure: {
				_tag: "InteractionUnavailableError",
				interactionUid: "required-subjects",
				branch: first === "dragged" ? "target" : "dragged",
				reason: "subject-changed",
			},
		});
		expect(result.after).toBe(result.before);
		expect(result.hydrated.items.map(({ id }) => id)).toEqual(
			result.before.runtime.items.map(({ id }) => id),
		);
	},
);
