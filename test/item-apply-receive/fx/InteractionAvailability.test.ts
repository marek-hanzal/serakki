import { Effect, Result } from "effect";
import { expect, it } from "vitest";
import { ConditionSchema } from "~/condition/schema/ConditionSchema";
import { applyReceiveItemsFx } from "~/item-apply-receive/fx/applyReceiveItemsFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { createInteractionTestConfig } from "~test/item-apply-receive/support/createInteractionTestConfig";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";

it("gates the selected interaction with its author's Self without falling through or mutating a rejected attempt", () => {
	for (const on of [
		"apply",
		"receive",
	] as const) {
		for (const blocked of [
			false,
			true,
		]) {
			const config = createInteractionTestConfig({
				rule: [
					{
						uid: "selected",
						on,
						selector: {
							type: "any",
						},
						available: "author",
					},
					{
						uid: "fallback",
						on,
						selector: {
							type: "any",
						},
					},
				],
			});
			config.items.source.conditions.push(
				ConditionSchema.parse({
					uid: "author",
					title: "Author",
					root: {
						type: "group" as const,
						operator: "and" as const,
						uid: "author-group",
						title: "Author",
						children: [
							{
								type: "range",
								min: blocked ? 2 : 1,
								query: {
									selector: {
										type: "item",
										itemUid: "source",
									},
									distance: "self",
								},
								hint: "Author gate blocks.",
							},
						],
					},
				}),
			);
			const observed = Effect.runSync(
				Effect.gen(function* () {
					const author = yield* spawnItemFx({
						id: "author",
						itemUid: "source",
						location: {
							scope: "board",
							space: readSpaceInstanceIdFn({
								spaceUid: "home",
							}),
							position: {
								x: 0,
								y: 0,
							},
						},
					});
					const other = yield* spawnItemFx({
						id: "other",
						itemUid: "target",
						location: {
							scope: "board",
							space: readSpaceInstanceIdFn({
								spaceUid: "home",
							}),
							position: {
								x: 1,
								y: 0,
							},
						},
					});
					const source = on === "apply" ? author : other;
					const target = on === "apply" ? other : author;
					const before = yield* readRuntimeFx();
					const result = yield* Effect.result(
						applyReceiveItemsFx({
							sourceItemId: source.id,
							sourceRevision: source.revision,
							targetItemId: target.id,
							targetRevision: target.revision,
						}),
					);
					return {
						before,
						result,
						after: yield* readRuntimeFx(),
					};
				}).pipe(
					useGameFx({
						config,
					}),
				),
			);
			if (blocked) {
				expect(Result.isFailure(observed.result)).toBe(true);
				if (Result.isFailure(observed.result))
					expect(observed.result.failure).toMatchObject({
						_tag: "InteractionUnavailableError",
						interactionUid: "selected",
						reason: "availability-unmet",
						conditionUid: "author",
						ruleSetUid: "author-group",
						ruleIndex: 0,
						hint: "Author gate blocks.",
					});
				expect(observed.after).toEqual(observed.before);
			} else {
				expect(Result.isSuccess(observed.result)).toBe(true);
				expect(
					observed.after.items.find(({ id }) => id === "author")?.interactionSequence,
				).toBe(1);
			}
		}
	}
});
