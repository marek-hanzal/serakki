import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import { Effect } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";

import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { startLineFx } from "~/production-job/fx/startLineFx";
import {
	configFn as baseConfigFn,
	tableFn,
	spaceFn,
	SettlementTestUids as U,
} from "../OutcomeSettlement.test/fixture";

export const NavigationTestUids = {
	visitRoom: 201,
	returnHome: 202,
} as const;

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
	const owner = config.items[U.owner];
	if (owner === undefined) throw new Error("Expected an owner definition.");
	const production = owner.production;
	if (production === undefined) throw new Error("Expected a Production owner.");
	const firstLine = production.lines[0];
	if (firstLine === undefined) throw new Error("Expected the original Run recipe.");
	owner.ui = "production";
	for (const [uid, space] of [
		[
			NavigationTestUids.visitRoom,
			{
				type: "inventory",
				spaceUid: U.room2,
			},
		],
		[
			NavigationTestUids.returnHome,
			{
				type: "space",
				spaceUid: U.home,
			},
		],
	] as const) {
		production.lines.push({
			...firstLine,
			uid,
			outcome: tableFn([
				spaceFn(space),
			]),
		});
	}
	return config;
};

const advanceFx = () =>
	advanceRuntimeElapsedFx({
		elapsedMs: SimulationStepMs,
	});

const navigateOwnerLineFx = (uid: IdSchema.Type, ownerItemId: RuntimeIdSchema.Type) =>
	Effect.gen(function* () {
		yield* startLineFx({
			ownerItemId,
			productionUid: uid,
		});
		yield* advanceFx();
	});

export const navigateOwnerFx = (ownerItemId: RuntimeIdSchema.Type) =>
	Effect.gen(function* () {
		yield* navigateOwnerLineFx(NavigationTestUids.visitRoom, ownerItemId);
		yield* navigateOwnerLineFx(NavigationTestUids.returnHome, ownerItemId);
	});

export const nestedConfigFn = () => {
	const config = configFn();
	const room = config.spaces.find(({ uid }) => uid === U.room2);
	if (room === undefined) throw new Error("Expected the Inventory room definition.");
	room.board.push({
		itemUid: U.owner,
		x: 0,
		y: 0,
	});
	return config;
};

const readVisitedOwnerFx = Effect.gen(function* () {
	const { currentSpace, items } = yield* readRuntimeFx();
	const owner = items.find(({ location }) => location.space === currentSpace);
	if (owner === undefined) return yield* Effect.die("Expected an owner on the visited Board.");
	return {
		space: currentSpace,
		ownerItemId: owner.id,
	};
});

export const navigateNestedInventoryFx = (ownerItemId: RuntimeIdSchema.Type) =>
	Effect.gen(function* () {
		yield* navigateOwnerLineFx(NavigationTestUids.visitRoom, ownerItemId);
		const outer = yield* readVisitedOwnerFx;
		yield* navigateOwnerLineFx(NavigationTestUids.visitRoom, outer.ownerItemId);
		const inner = yield* readVisitedOwnerFx;
		yield* navigateOwnerLineFx(NavigationTestUids.returnHome, inner.ownerItemId);
		return {
			outerSpace: outer.space,
			innerSpace: inner.space,
			nestedId: outer.ownerItemId,
		};
	});
