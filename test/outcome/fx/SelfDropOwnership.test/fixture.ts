import { BackgroundSimulationWindowMs } from "~/game-tick/constant/BackgroundSimulationWindowMs";
import { Effect } from "effect";
import { constantOutcomeConditions } from "~test/condition/support/constantConditions";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { configFn as baseConfigFn, tableFn, spaceFn } from "../OutcomeSettlement.test/fixture";

export const drop = tableFn([
	{
		type: "item",
		subject: "self",
		placement: "drop",
		destination: "previous",
		...constantOutcomeConditions,
	},
]);

export const configFn = () => {
	const config = baseConfigFn(drop);
	const owner = config.items.owner;
	const production = owner.production;
	if (production === undefined) throw new Error("Expected a Production owner.");
	owner.ui = "production";
	for (const [uid, space] of [
		[
			"visit-room",
			{
				type: "inventory",
				spaceUid: "room-2",
			},
		],
		[
			"return-home",
			{
				type: "space",
				spaceUid: "home",
			},
		],
	] as const) {
		owner.lines.push({
			...owner.lines[0],
			uid,
			outcome: tableFn([
				spaceFn(space),
			]),
		});
		production.lines.push({
			...production.lines[0],
			uid,
			lineUid: uid,
			default: false,
		});
	}
	config.items.producer = {
		...owner,
		uid: "producer",
		title: "Producer",
		lines: [
			{
				...owner.lines[0],
				uid: "reserve-work",
				title: "Reserve owner",
				outcome: undefined,
				input: [
					{
						type: "materials",
						mode: "reserve",
						quantity: 1,
						query: {
							selector: {
								type: "item",
								itemUid: "owner",
							},
							distance: "far",
						},
					},
				],
			},
		],
		production: {
			maxQueueSize: 1,
			lines: [
				{
					...production.lines[0],
					uid: "reserve-work",
					lineUid: "reserve-work",
					runtimeMs: 2000,
				},
			],
		},
	};
	config.items.portal = {
		...config.items.reward,
		uid: "portal",
		title: "Portal",
		ui: "detail",
		lines: [
			{
				...owner.lines[0],
				uid: "receiver-previous",
				title: "Receiver Previous",
				input: [],
				outcome: drop,
			},
		],
		interactions: [
			{
				uid: "receive-previous",
				on: "receive",
				selector: {
					type: "any",
				},
				dragged: [
					{
						lineUid: "receiver-previous",
						weight: 1,
					},
				],
			},
		],
	};
	return config;
};

export const navigateOwnerFx = Effect.gen(function* () {
	for (const uid of [
		"visit-room",
		"return-home",
	]) {
		yield* enqueueLineFx({
			ownerItemId: "owner-live",
			executionUid: readItemLineUseUidFn({
				type: "production",
				uid,
			}),
		});
		yield* advanceRuntimeElapsedFx({
			elapsedMs: BackgroundSimulationWindowMs,
		});
	}
});
