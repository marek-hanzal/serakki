import { InteractionTestUids as U } from "~test/item-apply-receive/support/createInteractionTestConfig";
import { match } from "ts-pattern";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { ConditionSchema } from "~/condition/schema/ConditionSchema";
import { dropItemFx } from "~/item-interaction/fx/dropItemFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import {
	createInteractionTestConfig,
	exactDropCommandFn,
} from "~test/item-apply-receive/support/createInteractionTestConfig";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";

const L = {
	selected: 601,
	fallback: 602,
	targets: 701,
	charge: 702,
	available: 703,
	availableGroup: 704,
} as const;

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
				const config = createInteractionTestConfig({
					rule: [
						{
							uid: L.selected,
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
										itemUid: U.target,
									}),
								)
								.with(
									{
										on: "apply",
									},
									() => ({
										type: "group" as const,
										groupUid: L.targets,
									}),
								)
								.otherwise(() => ({
									type: "any" as const,
								})),
							[branch]: {
								type: "sequence",
								available: L.available,
								outcome: [
									{
										type: "counter",
										counterUid: L.charge,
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
							uid: L.fallback,
							on,
							selector: {
								type: "item",
								itemUid: U.target,
							},
						},
					],
				});
				config.groups = [
					{
						uid: L.targets,
						title: "Targets",
					},
				];
				config.counters = [
					{
						uid: L.charge,
						title: "Charge",
					},
				];
				config.items[U.target].groups = [
					L.targets,
				];
				const authorHasCharge = (gate === "owner") !== blocked;
				for (const [item, initial] of [
					[
						config.items[U.source],
						Number(authorHasCharge),
					],
					[
						config.items[U.target],
						Number(!authorHasCharge),
					],
				] as const)
					item.counters = [
						{
							uid: L.charge,
							initial,
							min: 0,
						},
					];
				config.items[U.source].conditions.push(
					ConditionSchema.parse({
						uid: L.available,
						title: "Author",
						root: {
							type: "group" as const,
							operator: "and" as const,
							uid: L.availableGroup,
							title: "Author",
							children: [
								{
									type: "counter",
									counterUid: L.charge,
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
							itemUid: U.source,
							spaceUid: U.home,
							position: {
								x: 0,
								y: 0,
							},
						});
						const other = yield* spawnItemFx({
							itemUid: U.target,
							spaceUid: U.home,
							position: {
								x: 1,
								y: 0,
							},
						});
						const source = on === "apply" ? author : other;
						const target = on === "apply" ? other : author;
						const before = yield* readRuntimeFx();
						const result = yield* dropItemFx(exactDropCommandFn(source, target));
						return {
							before,
							author,
							other,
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
					expect(observed.result).toMatchObject({
						kind: "reject",
						reason: "blocked",
					});
					expect(observed.after).toEqual(observed.before);
				} else {
					expect(observed.result).toMatchObject({
						kind: "interaction",
						interactionUid: L.selected,
						on,
					});
					expect(
						observed.after.items.find(
							({ id }) =>
								id === (gate === "owner" ? observed.author.id : observed.other.id),
						)?.counters?.[L.charge].value,
					).toBe(0);
					expect(observed.after.time).toBe(
						gate === "counterparty" ? 180 : observed.before.time,
					);
					expect(
						observed.after.items.find(({ id }) => id === observed.author.id)?.revision,
					).toBeGreaterThan(observed.author.revision);
				}
			}
		}
	},
);
