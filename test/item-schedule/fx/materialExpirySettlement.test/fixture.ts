import { readLineExecutionUidFn } from "~/line-execution/fn/readLineExecutionUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { bufferInputMaterialForTestFx } from "~test/support/bufferInputMaterialForTestFx";
import { startLineFx } from "~test/line-execution/support/startLineTestFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { createTemporaryMaterialLifecycleTestConfig } from "../temporaryMaterialLifecycle.test/createTemporaryMaterialLifecycleTestConfig";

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
		executionUid:readLineExecutionUidFn({type:"production",uid:"line:owner"}),
		inputIndex: 0,
		sourceItemId: input.id,
		sourceItemRevision: input.revision,
	});
});

export const startMaterialJobFx = Effect.fn("startMaterialJobFx")(function* () {
	yield* prepareMaterialOwnerFx();
	yield* startLineFx({
		ownerItemId: "owner",
		executionUid:readLineExecutionUidFn({type:"production",uid:"line:owner"}),
	});
});

export const lastUnitConfigFn = (terminationMode: "loose-kill" | "kill-switch") => {
	const base = createTemporaryMaterialLifecycleTestConfig();
	const owner = base.items.owner!;
	const line = owner.lines[0]!;
	return GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			owner: {...owner,terminationMode,lines:[{...line,input: line.input.map((input) => ({
							...input,
							units: {
								from: "self",
								cost: 1,
							},
						}))},{...base.items.temporary!.lines[0]!,uid: "line:owner:termination"}],production:{maxQueueSize:1,lines:[{uid:({...line,input: line.input.map((input) => ({
							...input,
							units: {
								from: "self",
								cost: 1,
							},
						}))}).uid,lineUid:({...line,input: line.input.map((input) => ({
							...input,
							units: {
								from: "self",
								cost: 1,
							},
						}))}).uid,runtimeMs:0,default:false,ui:"default",show:"condition:always",hide:"condition:never"}]},units:{amount: 1,lines:["line:owner:termination"]}},
			temporary: {
				...base.items.temporary,
				lifetime: base.items.temporary!.lifetime,
				terminationMode,
				lines: [
					{
						...base.items.temporary!.lines[0]!,
						outcome: undefined,
					},
				],
			},
		},
	});
};
