import { match } from "ts-pattern";
import { Effect, Result } from "effect";
import { expect, it } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { ConditionSchema } from "~/condition/schema/ConditionSchema";
import { applyReceiveItemsFx } from "~/item-apply-receive/fx/applyReceiveItemsFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { createInteractionTestConfig } from "~test/item-apply-receive/support/createInteractionTestConfig";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";

it.each([
	"owner",
	"counterparty",
] as const)(
	"gates the selected interaction at the %s with its exact Self without falling through",
	(gate) => {
		for (const on of [
			"apply",
			"receive",
		] as const) {
			for (const blocked of [
				false,
				true,
			]) {
				const ownerBranch = on === "apply" ? "dragged" : "receiver";
				const counterpartyBranch = on === "apply" ? "receiver" : "dragged";
				const branch = gate === "owner" ? ownerBranch : counterpartyBranch;
				const runtimeBranch = branch === "receiver" ? "target" : "dragged";
				const config = createInteractionTestConfig({
					rule: [
						{
							uid: "selected",
							on,
							selector: match({
								gate,
								on,
							})
								.with(
									{
										gate: "counterparty",
									},
									() => ({
										type: "item" as const,
										itemUid: "target",
									}),
								)
								.with(
									{
										on: "apply",
									},
									() => ({
										type: "group" as const,
										group: "targets",
									}),
								)
								.otherwise(() => ({
									type: "any" as const,
								})),
							[branch]: {
								type: "sequence",
								available: "author",
								outcome: [
									{
										type: "counter",
										counterUid: "charge",
										delta: -1,
									},
									...(gate === "owner"
										? []
										: [
												{
													type: "time" as const,
													time: 180,
												},
											]),
								],
							},
						},
						{
							uid: "fallback",
							on,
							selector: {
								type: "item",
								itemUid: "target",
							},
						},
					],
				});
				config.counters = [
					{
						uid: "charge",
						title: "Charge",
					},
				];
				config.items.target.groups = [
					"targets",
				];
				const authorHasCharge = (gate === "owner") !== blocked;
				for (const [item, initial] of [
					[
						config.items.source,
						Number(authorHasCharge),
					],
					[
						config.items.target,
						Number(!authorHasCharge),
					],
				] as const)
					item.counters = [
						{
							uid: "charge",
							initial,
							min: 0,
						},
					];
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
									type: "counter",
									counterUid: "charge",
									min: 1,
									hint: "Author gate blocks.",
								},
							],
						},
					}),
				);
				GameConfigSchema.parse(config);
				const observed = Effect.runSync(
					Effect.gen(function* () {
						const author = yield* spawnItemFx({
							id: "author",
							itemUid: "source",
							location: {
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
							branch: runtimeBranch,
							conditionUid: "author",
							ruleSetUid: "author-group",
							ruleIndex: 0,
							hint: "Author gate blocks.",
						});
					expect(observed.after).toEqual(observed.before);
				} else {
					expect(Result.isSuccess(observed.result)).toBe(true);
					expect(
						observed.after.items.find(
							({ id }) => id === (gate === "owner" ? "author" : "other"),
						)?.counters?.charge.value,
					).toBe(0);
					expect(observed.after.time).toBe(
						gate === "counterparty" ? 180 : observed.before.time,
					);
					expect(
						observed.after.items.find(({ id }) => id === "author")?.interactionSequence,
					).toBe(1);
				}
			}
		}
	},
);
