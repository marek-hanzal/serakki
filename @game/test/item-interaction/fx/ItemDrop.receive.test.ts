import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { timeConditions } from "~test/condition/support/timeConditions";
import {
	InteractionTestUids as U,
	createInteractionTestConfig,
	sequenceFn,
} from "~test/item-apply-receive/support/createInteractionTestConfig";
import { createDropFixtureFx, exactReferenceFn } from "../support/dropItemFixture";

const R = {
	incoming: 301,
	notThisItem: 401,
	selectedGroup: 402,
	laterAny: 403,
	daytime: 1011,
	nighttime: 1013,
} as const;
const rules = {
	notThisItem: {
		uid: R.notThisItem,
		on: "receive",
		selector: {
			type: "item",
			itemUid: U.target,
		},
	},
	selectedGroup: (available: number) => ({
		uid: R.selectedGroup,
		on: "receive",
		selector: {
			type: "group",
			groupUid: R.incoming,
		},
		dragged: {
			...sequenceFn({
				type: "time",
				timeOfDayMs: 43_200_000,
			}),
			available,
		},
	}),
	laterAny: {
		uid: R.laterAny,
		on: "receive",
		selector: {
			type: "any",
		},
	},
} satisfies Record<
	string,
	| createInteractionTestConfig.Interaction
	| ((available: number) => createInteractionTestConfig.Interaction)
>;
type Rules = readonly [
	createInteractionTestConfig.Interaction,
	...createInteractionTestConfig.Interaction[],
];
const configFn = (interactions: Rules) =>
	createInteractionTestConfig({
		board: {
			width: 3,
			height: 2,
		},
		groups: [
			{
				uid: R.incoming,
				title: "incoming",
			},
		],
		items: [
			{
				uid: U.source,
				groups: [
					R.incoming,
				],
			},
			{
				uid: U.target,
				// The selected rule's availability reads these Target-owned facts.
				...timeConditions({
					daytime: R.daytime,
					daytimeRuleSet: 1012,
					nighttime: R.nighttime,
					nighttimeRuleSet: 1014,
				}),
				interactions: [
					...interactions,
				],
			},
		],
	});
const attemptFx = (interactions: Rules) =>
	Effect.gen(function* () {
		const fixture = yield* createDropFixtureFx(configFn(interactions)),
			source = fixture.spawnFn(U.source, 0),
			target = fixture.spawnFn(U.target, 1);
		const preview = fixture.previewWithLeaseFn(source, {
			kind: "slot",
			location: target.location,
			occupant: {
				itemId: target.id,
				itemUid: target.itemUid,
			},
		});
		const before = fixture.readCheckpointFn();
		const { result } = fixture.dropFn({
			kind: "exact",
			source: exactReferenceFn(source),
			target: {
				kind: "slot",
				location: target.location,
				occupant: {
					itemId: target.id,
					revision: target.revision,
				},
			},
		});
		return {
			before,
			after: fixture.readCheckpointFn(),
			preview,
			result,
		};
	});
// A selected refusal must never execute a later catch-all or Swap.
it.effect(
	"selects ordered Receive rules by incoming selector and distinguishes no match from selected rejection",
	() =>
		Effect.gen(function* () {
			const blocked = yield* attemptFx([
				rules.notThisItem,
				rules.selectedGroup(R.nighttime),
				rules.laterAny,
			]);
			expect(blocked.preview.kind).toBe("interaction");
			expect(blocked.result).toMatchObject({
				kind: "reject",
				reason: "blocked",
			});
			expect(blocked.after).toEqual(blocked.before);
			expect(
				(yield* attemptFx([
					rules.notThisItem,
					rules.selectedGroup(R.daytime),
					rules.laterAny,
				])).result,
			).toMatchObject({
				kind: "interaction",
				interactionUid: R.selectedGroup,
				on: "receive",
			});
			const swapped = yield* attemptFx([
				rules.notThisItem,
			]);
			expect(swapped.preview.kind).toBe("swap");
			expect(swapped.result.kind).toBe("swap");
			expect(
				(yield* attemptFx([
					rules.notThisItem,
					rules.laterAny,
				])).result,
			).toMatchObject({
				kind: "interaction",
				interactionUid: R.laterAny,
				on: "receive",
			});
		}),
);
