import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { bufferInputMaterialForTestFx } from "~test/support/bufferInputMaterialForTestFx";
import { startLineFx } from "~test/production-job/support/startLineTestFx";
import { spawnItemFx } from "~test/support/spawnItemFx";

export const boardFn = (x: number) => ({
	scope: "board" as const,
	space: readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
	position: {
		x,
		y: 0,
	},
});

export const prepareMaterialOwnerFx = Effect.fn("prepareMaterialOwnerFx")(function* () {
	yield* spawnItemFx({
		id: "owner",
		itemUid: "owner",

		location: boardFn(0),
	});
	const input = yield* spawnItemFx({
		id: "input",
		itemUid: "temporary",

		location: boardFn(1),
	});
	yield* bufferInputMaterialForTestFx({
		ownerItemId: "owner",
		executionUid: readItemLineUseUidFn({
			type: "production",
			uid: "line:owner",
		}),
		inputIndex: 0,
		sourceItemId: input.id,
		sourceItemRevision: input.revision,
	});
});

export const startMaterialJobFx = Effect.fn("startMaterialJobFx")(function* () {
	yield* prepareMaterialOwnerFx();
	yield* startLineFx({
		ownerItemId: "owner",
		executionUid: readItemLineUseUidFn({
			type: "production",
			uid: "line:owner",
		}),
	});
});
