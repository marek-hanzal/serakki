// long-file: 254 lines; the reset contact's walker, receiver and successors share the roll and transfer contract.
import type { z } from "zod";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { WeightedOutcomeSchema } from "~/outcome/schema/WeightedOutcomeSchema";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import { Uids } from "../../world/constant/Uids";
import { itemFn } from "../../world/fn/itemFn";
import { ContactRoll } from "../constant/ContactRoll";
import { HasCounterProbe } from "../constant/HasCounterProbe";

const receiver = {
	type: "item",
	itemUid: Uids.spaceContactTarget,
} as const;
const { walker: walkerCounter, receiver: receiverCounter } = HasCounterProbe.contact;
const unavailableSet = {
	type: "sequence",
	available: Uids.spaceContactClosed,
	weight: 128,
	outcome: [
		{
			type: "replace",
			itemUid: Uids.plug,
		},
	],
} satisfies z.input<typeof WeightedOutcomeSchema>;
const [firstReplacement, secondReplacement] = ContactRoll.replacements;
const cargoFn = (
	itemUid: number,
	quantity = {
		min: 1,
		max: 1,
	},
) => ({
	type: "item" as const,
	subject: "item" as const,
	itemUid,
	quantity,
	placement: "drop" as const,
});

const receiverSetFn = (
	{ itemUid, weight }: (typeof ContactRoll.replacements)[number],
	available?: number,
) =>
	({
		type: "roll",
		weight,
		available,
		roll: [
			{
				chance: 0,
				outcome: [
					{
						type: "remove",
					},
				],
			},
			{
				chance: ContactRoll.chance,
				outcome: [
					cargoFn(ContactRoll.beforeItemUid),
				],
			},
			{
				chance: 100,
				outcome: [
					{
						type: "counter",
						counterUid: receiverCounter,
						delta: 2,
					},
					{
						type: "replace",
						itemUid,
						available: Uids.spaceContactLeftOriginal,
					},
					{
						type: "counter-transfer",
						counterUid: receiverCounter,
					},
					{
						type: "counter-transfer",
						counterUid: walkerCounter,
					},
					{
						type: "playlist",
						playlistUid: Uids.workshopPlaylist,
					},
					cargoFn(ContactRoll.quantity.itemUid, ContactRoll.quantity.range),
				],
			},
			{
				chance: ContactRoll.chance,
				outcome: [
					cargoFn(ContactRoll.afterItemUid),
				],
			},
		],
	}) satisfies z.input<typeof WeightedOutcomeSchema>;

/** The contact reads the new active layout and the receiver created by the reset. */
export const createSpaceContactProbeFn = () =>
	[
		{
			...itemFn(Uids.spaceContactWalker, "Walker entering a reset Board"),
			counters: [
				{
					uid: walkerCounter,
					initial: 0,
					min: 0,
				},
			],
			conditions: [
				{
					uid: Uids.spaceContactReady,
					title: "Receiver uses the reset layout and its own Counter",
					root: {
						type: "group",
						uid: Uids.spaceContactReceiverGroup,
						title: "Read the reset Board and the new receiver",
						operator: "and",
						children: [
							{
								type: "in-space",
								spaceUid: Uids.spaceContactLayout,
							},
							{
								type: "has-counter",
								counterUid: receiverCounter,
							},
							{
								type: "has-counter",
								counterUid: walkerCounter,
								not: true,
							},
						],
					},
				},
				{
					uid: Uids.spaceContactLeftOriginal,
					title: "Receiver is outside the original layout",
					root: {
						type: "in-space",
						spaceUid: Uids.reachBoard,
						not: true,
					},
				},
				{
					uid: Uids.spaceContactClosed,
					title: "Requires the compact layout",
					root: {
						type: "in-space",
						spaceUid: Uids.compactBoard,
					},
				},
			],
			interval: [
				{
					uid: Uids.spaceContactClosedInterval,
					intervalMs: SimulationStepMs,
					type: "roll-set",
					sets: [
						unavailableSet,
					],
				},
				{
					uid: Uids.spaceContactInterval,
					intervalMs: SimulationStepMs,
					type: "sequence",
					outcome: [
						{
							type: "space-reset",
							spaceUid: Uids.spaceContactLayout,
							targetSpaceUid: Uids.reachBoard,
						},
						{
							type: "item",
							subject: "self",
							placement: "drop",
							destination: {
								type: "space",
								spaceUid: Uids.reachBoard,
							},
						},
						{
							type: "move",
							target: receiver,
						},
					],
				},
			],
			interactions: [
				{
					uid: Uids.spaceContactRule,
					on: "apply",
					selector: receiver,
					dragged: {
						type: "roll-set",
						sets: [
							unavailableSet,
							{
								type: "sequence",
								weight: 3,
								available: Uids.spaceContactLeftOriginal,
								outcome: [
									{
										type: "remove",
									},
								],
							},
						],
					},
					receiver: {
						type: "roll-set",
						available: Uids.spaceContactReady,
						sets: [
							receiverSetFn(firstReplacement, Uids.spaceContactLeftOriginal),
							unavailableSet,
							receiverSetFn(secondReplacement),
						],
					},
				},
			],
		},
		{
			...itemFn(Uids.spaceContactTarget, "Receiver created by reset"),
			counters: [
				{
					uid: receiverCounter,
					initial: -3,
					min: -7,
					max: 9,
				},
			],
		},
		...ContactRoll.replacements.map(({ itemUid, title }) => ({
			...itemFn(itemUid, title),
			counters: [
				{
					uid: receiverCounter,
					initial: 50,
					min: 10,
					max: 100,
				},
				{
					uid: walkerCounter,
					initial: 4,
					min: 1,
					max: 6,
				},
			],
		})),
	] satisfies z.input<ItemSchema>[];
