import type { z } from "zod";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import { Uids } from "../../world/constant/Uids";
import { itemFn } from "../../world/fn/itemFn";
import { ClockProbe } from "../constant/ClockProbe";

const step = {
	type: "move",
	target: {
		type: "item",
		itemUid: Uids.contactTarget,
	},
} as const;

const walkerInitial = -2;
const targetInitial = 2;
const advance = 1;
const counterFn = (initial: number) => ({
	uid: Uids.contactCounter,
	initial,
	min: walkerInitial,
	max: targetInitial,
});
const exactFn = (value: number) => ({
	type: "counter" as const,
	counterUid: Uids.contactCounter,
	min: value,
	max: value,
});

/** Apply combines the original Board and clock with each participant's Counter and the current Atmosphere. */
export const createContactProbeFn = () =>
	[
		{
			...itemFn(Uids.contactWalker, "Walker with pinned contact"),
			counters: [
				counterFn(walkerInitial),
			],
			conditions: [
				{
					uid: Uids.contactOrigin,
					title: "Find the original Walker and Target on either side of the new origin",
					root: {
						type: "pattern",
						cells: [
							{
								dx: -1,
								dy: 0,
								expect: {
									type: "item",
									itemUid: Uids.contactWalker,
								},
							},
							{
								dx: 1,
								dy: 0,
								expect: step.target,
							},
						],
					},
				},
				{
					uid: Uids.contactWalkerValue,
					title: "Dragged Self sees its Counter after the first Move",
					root: exactFn(walkerInitial + advance),
				},
				{
					uid: Uids.contactReceiver,
					title: "Receiver checks its Counter and the original Walker position",
					root: {
						type: "group",
						uid: Uids.contactReceiverGroup,
						title: "Receiver needs its own Counter and no close Walker",
						operator: "and",
						children: [
							exactFn(targetInitial),
							{
								type: "range",
								query: {
									distance: "close",
									selector: {
										type: "item",
										itemUid: Uids.contactWalker,
									},
								},
								max: 0,
							},
						],
					},
				},
				{
					uid: Uids.contactPhase,
					title: "The new Atmosphere still reads the morning clock at contact",
					root: {
						type: "atmosphere-phase",
						space: {
							type: "origin",
						},
						atmosphereUid: Uids.clockAtmosphere,
						phaseUid: Uids.atmosphereMorningPhase,
					},
				},
			],
			interval: [
				{
					uid: Uids.contactWalk,
					intervalMs: SimulationStepMs,
					type: "sequence",
					outcome: [
						step,
						{
							type: "counter",
							counterUid: Uids.contactCounter,
							delta: advance,
						},
						{
							type: "atmosphere",
							atmosphereUid: Uids.clockAtmosphere,
							durationMs: 0,
						},
						{
							type: "time",
							timeOfDayMs: ClockProbe.lateMs,
						},
						{
							type: "playlist",
							playlistUid: Uids.workshopPlaylist,
						},
						step,
						// A second Billet exposes a stale plan replayed by the next Walker's empty weighted pulse.
						{
							type: "item",
							subject: "item",
							itemUid: Uids.billet,
							quantity: {
								min: 1,
								max: 1,
							},
							placement: "drop",
						},
					],
				},
			],
			interactions: [
				{
					uid: Uids.contactMerge,
					on: "apply",
					selector: step.target,
					dragged: {
						type: "sequence",
						available: Uids.contactOrigin,
						outcome: [
							{
								type: "remove",
								available: Uids.contactWalkerValue,
							},
						],
					},
					receiver: {
						type: "sequence",
						available: Uids.contactReceiver,
						outcome: [
							{
								type: "replace",
								itemUid: Uids.merged,
								available: Uids.contactPhase,
							},
						],
					},
				},
			],
		},
		{
			...itemFn(Uids.contactTarget, "Target with pinned contact"),
			counters: [
				counterFn(targetInitial),
			],
		},
	] satisfies z.input<ItemSchema>[];
