import { BackgroundSimulationWindowMs } from "~/game-tick/constant/BackgroundSimulationWindowMs";
import { Effect } from "effect";

import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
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
		production.lines.push({
			...production.lines[0],
			uid,
			outcome: tableFn([
				spaceFn(space),
			]),
		});
	}
	config.items.producer = {
		...owner,
		uid: "producer",
		title: "Producer",

		production: {
			maxQueueSize: 1,
			defaultLineUid: "reserve-work",
			lines: [
				{
					...production.lines[0],
					...production.lines[0],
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
					uid: "reserve-work",
					runtimeMs: {
						base: 2000,
					},
				},
			],
		},
	};
	config.items.portal = {
		...config.items.reward,
		uid: "portal",
		title: "Portal",
		ui: "detail",

		interactions: [
			{
				uid: "receive-previous",
				on: "receive",
				selector: {
					type: "any",
				},
				dragged: [
					{
						...production.lines[0],
						uid: "receiver-previous",
						title: "Receiver Previous",
						input: [],
						outcome: drop,
						weight: 1,
					},
				],
			},
		],
	};
	return config;
};

const advanceFx = () =>
	advanceRuntimeElapsedFx({
		elapsedMs: BackgroundSimulationWindowMs,
	});

const navigateOwnerLineFx = (uid: string, ownerItemId = "owner-live") =>
	Effect.gen(function* () {
		yield* enqueueLineFx({
			ownerItemId,
			executionUid: readItemLineUseUidFn({
				type: "production",
				uid,
			}),
		});
		yield* advanceFx();
	});

export const navigateOwnerFx = Effect.gen(function* () {
	yield* navigateOwnerLineFx("visit-room");
	yield* navigateOwnerLineFx("return-home");
});

export const nestedConfigFn = () => {
	const config = configFn();
	const room = config.spaces?.find(({ uid }) => uid === "room-2");
	if (room === undefined) throw new Error("Expected the Inventory room definition.");
	room.board.push({
		itemUid: "owner",
		x: 0,
		y: 0,
	});
	return config;
};

const readVisitedOwnerFx = Effect.gen(function* () {
	const { currentSpace, items } = yield* readRuntimeFx();
	const owner = items.find(
		({ location }) => location.scope === "board" && location.space === currentSpace,
	);
	if (owner === undefined) return yield* Effect.die("Expected an owner on the visited Board.");
	return {
		space: currentSpace,
		ownerItemId: owner.id,
	};
});

export const navigateNestedInventoryFx = Effect.gen(function* () {
	yield* navigateOwnerLineFx("visit-room");
	const outer = yield* readVisitedOwnerFx;
	yield* navigateOwnerLineFx("visit-room", outer.ownerItemId);
	const inner = yield* readVisitedOwnerFx;
	yield* navigateOwnerLineFx("return-home", inner.ownerItemId);
	return {
		outerSpace: outer.space,
		innerSpace: inner.space,
		nestedId: outer.ownerItemId,
	};
});
