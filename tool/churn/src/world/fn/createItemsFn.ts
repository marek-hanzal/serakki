import type { z } from "zod";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import { PatternProbe } from "../../coverage/constant/PatternProbe";
import { HasCounterProbe } from "../../coverage/constant/HasCounterProbe";
import { PopulationProbe } from "../../coverage/constant/PopulationProbe";
import { ReachProbe } from "../../coverage/constant/ReachProbe";
import { createActionProbeFn } from "../../coverage/fn/createActionProbeFn";
import { createAllocationProbeFn } from "../../coverage/fn/createAllocationProbeFn";
import { createContactProbeFn } from "../../coverage/fn/createContactProbeFn";
import { createDeadlineProbeFn } from "../../coverage/fn/createDeadlineProbeFn";
import { createHoldProbeFn } from "../../coverage/fn/createHoldProbeFn";
import { createIntervalProbeFn } from "../../coverage/fn/createIntervalProbeFn";
import { createNavigationProbeFn } from "../../coverage/fn/createNavigationProbeFn";
import { createOrderProbeFn } from "../../coverage/fn/createOrderProbeFn";
import { createProbeFn } from "../../coverage/fn/createProbeFn";
import { createRangeProbeFn } from "../../coverage/fn/createRangeProbeFn";
import { createReceiveProbeFn } from "../../coverage/fn/createReceiveProbeFn";
import { createRoutingProbeFn } from "../../coverage/fn/createRoutingProbeFn";
import { createTransportProbeFn } from "../../coverage/fn/createTransportProbeFn";
import { createRunWhileProbeFn } from "../../coverage/fn/createRunWhileProbeFn";
import { createSpaceContactProbeFn } from "../../coverage/fn/createSpaceContactProbeFn";
import { createSpaceProbeFn } from "../../coverage/fn/createSpaceProbeFn";
import type { ScenarioSchema } from "../../scenario/schema/ScenarioSchema";
import { Uids } from "../constant/Uids";
import { createHolderFn } from "./createHolderFn";
import { createWorkshopFn } from "./createWorkshopFn";
import { itemFn } from "./itemFn";

/** Combines each authored Item family in one catalog for the Churn world. */
export const createItemsFn = (
	production: ScenarioSchema.Type["production"],
	inventoryDepth: number,
	rollbackBoards: number,
) => {
	const walker = {
		...itemFn(Uids.walker, "Walker"),
		interval: [
			{
				uid: Uids.move,
				intervalMs: SimulationStepMs,
				type: "sequence",
				outcome: [
					{
						type: "move",
						target: {
							type: "item",
							itemUid: Uids.target,
						},
					},
				],
			},
		],
		interactions: [
			{
				uid: Uids.merge,
				on: "apply",
				selector: {
					type: "item",
					itemUid: Uids.target,
				},
				dragged: {
					type: "sequence",
					outcome: [
						{
							type: "remove",
						},
					],
				},
				receiver: {
					type: "sequence",
					outcome: [
						{
							type: "replace",
							itemUid: Uids.merged,
						},
					],
				},
			},
		],
	} satisfies z.input<ItemSchema>;
	const billet = {
		...itemFn(Uids.billet, "Billet"),
		groups: [
			Uids.billets,
		],
	};
	return Object.fromEntries(
		[
			createHolderFn(inventoryDepth, rollbackBoards),
			createActionProbeFn(),
			...createNavigationProbeFn(),
			createRoutingProbeFn(),
			createDeadlineProbeFn(),
			...createTransportProbeFn(),
			...createAllocationProbeFn(),
			createProbeFn(),
			createRangeProbeFn({
				itemUid: Uids.populationMarker,
				title: "Population marker",
				groupUid: Uids.populationGroup,
				intervalUid: Uids.populationInterval,
				ranges: PopulationProbe.ranges.map(({ query, ...range }) => ({
					...range,
					query: PopulationProbe.queries[query],
				})),
			}),
			createRangeProbeFn({
				itemUid: Uids.reachProbe,
				title: "Reach probe",
				groupUid: Uids.reachGroup,
				intervalUid: Uids.reachInterval,
				ranges: ReachProbe.ranges,
				patterns: PatternProbe.gates,
			}),
			{
				...itemFn(Uids.reachMarker, "Reach marker"),
				groups: [
					Uids.reachGroup,
				],
			},
			{
				...itemFn(Uids.reachCompanion, "Reach companion"),
				groups: [
					Uids.reachGroup,
				],
			},
			{
				...itemFn(Uids.populationCompanion, "Population companion"),
				counters: HasCounterProbe.targets
					.filter(({ present }) => !present)
					.map(({ uid }) => ({
						uid,
						initial: 0,
						min: 0,
					})),
				groups: [
					Uids.populationGroup,
				],
			},
			createWorkshopFn(production),
			walker,
			...createContactProbeFn(),
			...createSpaceContactProbeFn(),
			...createRunWhileProbeFn(),
			...createOrderProbeFn(),
			...createReceiveProbeFn(),
			...createIntervalProbeFn(),
			createHoldProbeFn(),
			billet,
			itemFn(Uids.target, "Merge target"),
			itemFn(Uids.merged, "Merged"),
			itemFn(Uids.ore, "Ore"),
			itemFn(Uids.shipment, "Shipment"),
			itemFn(Uids.finished, "Finished"),
			itemFn(Uids.plug, "Sink cargo"),
			createSpaceProbeFn(),
		].map((item) => [
			item.uid,
			item,
		]),
	);
};
