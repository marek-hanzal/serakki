import { createDropFixtureFx } from "~test/item-interaction/support/dropItemFixture";
import { match } from "ts-pattern";
import { Effect } from "effect";
import { expect, it } from "@effect/vitest";
import { ConditionSchema } from "~/condition/schema/ConditionSchema";
import {
	InteractionTestUids as U,
	createInteractionTestConfig,
} from "~test/item-apply-receive/support/createInteractionTestConfig";
import { exactDropCommandFn } from "~test/item-apply-receive/support/attemptInteractionFx";

const L = {
	selected: 601,
	fallback: 602,
	targets: 701,
	charge: 702,
	available: 703,
	availableGroup: 704,
} as const;

it.effect.each([
	"owner",
	"counterparty",
] as const)(
	"gates the selected interaction at the %s with its exact Self without falling through",
	(gate) =>
		Effect.gen(function* () {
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
														timeOfDayMs: 10_800_000,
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
					const observed = yield* Effect.scoped(
						Effect.gen(function* () {
							const fixture = yield* createDropFixtureFx(config),
								author = fixture.spawnFn(U.source, 0),
								other = fixture.spawnFn(U.target, 1),
								source = on === "apply" ? author : other,
								target = on === "apply" ? other : author,
								before = fixture.readCheckpointFn();
							const { result } = fixture.dropFn(exactDropCommandFn(source, target));
							const after = fixture.readCheckpointFn();
							return {
								before: before.state,
								after: after.state,
								author,
								other,
								result,
								beforeCheckpoint: before,
								afterCheckpoint: after,
							};
						}),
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
									id ===
									(gate === "owner" ? observed.author.id : observed.other.id),
							)?.counters?.[L.charge].value,
						).toBe(0);
						expect(observed.after.timeOfDayMs).toBe(
							gate === "counterparty" ? 10_800_000 : observed.before.timeOfDayMs,
						);
						expect(
							observed.after.items.find(({ id }) => id === observed.author.id)
								?.revision,
						).toBeGreaterThan(observed.author.revision);
					}
				}
			}
		}),
);
