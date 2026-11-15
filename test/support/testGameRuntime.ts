import { Effect } from "effect";
import { makeRuntimeIdAllocatorFx } from "~/runtime-identity/fx/makeRuntimeIdAllocatorFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

const identities = Effect.runSync(makeRuntimeIdAllocatorFx());
const home = Effect.runSync(identities.issue);

/** Small complete runtime for renderer tests that do not execute gameplay. */
export const testGameRuntime: RuntimeSchema.Type = {
	cheats: {
		everEnabled: false,
		speedUpGameplay: false,
	},
	time: 720,
	currentSpace: home,
	spaces: [
		{
			id: home,
			ownerId: 0,
			creatingDef: 21,
			activeDef: 21,
		},
	],
	items: [],
	jobs: [],
};
