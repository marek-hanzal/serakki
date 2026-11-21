import { Effect } from "effect";
import type { z } from "zod";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { StateItemSchema } from "~/game-persistence/schema/StateItemSchema";
import type { StateSchema } from "~/game-persistence/schema/StateSchema";
import { InteractionTestUids as U } from "~test/item-apply-receive/support/createInteractionTestConfig";
import { createDropFixtureFx } from "~test/item-interaction/support/dropItemFixture";

/** Authored runtime identities of the two participants, below the restored identity cursor. */
export const InteractionRefs = {
	source: {
		id: 1001,
		revision: 2001,
	},
	target: {
		id: 1002,
		revision: 2002,
	},
} as const;
type StateItem = z.infer<typeof StateSchema>["items"][number];
export const boardItemFn = (
	reference: {
		readonly id: number;
		readonly revision: number;
	},
	itemUid: number,
	x: number,
	space = 1,
	y = 0,
): StateItem => ({
	...reference,
	itemUid,
	location: {
		space,
		position: {
			x,
			y,
		},
	},
});
/** The home Space (runtime id 1) with the Source at 0 and the Target at 1 by default. */
export const interactionStateFn = (
	items: StateItem[] = [
		boardItemFn(InteractionRefs.source, U.source, 0),
		boardItemFn(InteractionRefs.target, U.target, 1),
	],
): z.infer<typeof StateSchema> => ({
	cheats: {
		everEnabled: false,
		speedUpGameplay: false,
	},
	timeOfDayMs: 43_200_000,
	currentSpace: 1,
	spaces: [
		{
			id: 1,
			ownerId: 0,
			creatingDef: U.home,
			activeDef: U.home,
		},
	],
	items,
	jobs: [],
});
/** These restore fixtures explicitly own roles below this issued prefix. */
export const interactionCheckpointFn = (
	state: z.infer<typeof StateSchema>,
): CheckpointSchema.Type => ({
	sequence: 0,
	identityCursor: 10000,
	random: [
		1,
		2,
		3,
		4,
	],
	state,
});
export const exactDropCommandFn = (
	source: Pick<z.infer<typeof StateItemSchema>, "id" | "revision" | "location">,
	target: Pick<z.infer<typeof StateItemSchema>, "id" | "revision" | "location">,
) => ({
	kind: "exact" as const,
	source: {
		itemId: source.id,
		revision: source.revision,
		location: source.location,
	},
	target: {
		kind: "slot" as const,
		location: target.location,
		occupant: {
			itemId: target.id,
			revision: target.revision,
		},
	},
});
/** Restores `state` and drops the authored Source exactly onto the authored Target. */
export const attemptInteractionFx = (
	config: GameConfigSchema.Type,
	state: z.infer<typeof StateSchema> = interactionStateFn(),
) =>
	Effect.gen(function* () {
		const fixture = yield* createDropFixtureFx(config, interactionCheckpointFn(state)),
			before = fixture.readCheckpointFn();
		const source = before.state.items.find(({ id }) => id === InteractionRefs.source.id),
			target = before.state.items.find(({ id }) => id === InteractionRefs.target.id);
		if (!source || !target)
			throw new Error("Expected exact authored interaction participants.");
		const { result: attempt, reply } = fixture.dropFn(exactDropCommandFn(source, target));
		return {
			fixture,
			before: before.state,
			after: fixture.readCheckpointFn().state,
			attempt,
			events: reply.events,
		};
	});
