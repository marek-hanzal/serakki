import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import {
	InteractionTestUids as U,
	createInteractionTestConfig,
	sequenceFn,
} from "~test/item-apply-receive/support/createInteractionTestConfig";
import { createDropFixtureFx, exactReferenceFn } from "../support/dropItemFixture";

const P = {
	portal: 18,
	unauthoredRoom: 199,
} as const;
const removeOnApplyFn = (uid: number, itemUid: number) => ({
	uid,
	on: "apply" as const,
	selector: {
		type: "item" as const,
		itemUid,
	},
	dragged: sequenceFn({
		type: "remove",
	}),
});
const portalConfig = createInteractionTestConfig({
	board: {
		width: 3,
		height: 2,
	},
	rule: removeOnApplyFn(301, P.portal),
	items: [
		{
			uid: P.portal,
			interactions: [
				removeOnApplyFn(302, U.target),
			],
			production: {
				lines: [
					{
						uid: 303,
						title: "Travel",
						input: [],
						outcome: sequenceFn({
							type: "space",
							space: {
								type: "space",
								spaceUid: P.unauthoredRoom,
							},
						}),
						runtimeMs: 0,
						ui: "default",
					},
				],
			},
		},
	],
});

// A destination outcome must not hijack the occupied target's ordinary drop semantics.
it.effect.each([
	{
		itemUid: U.source,
		kind: "interaction",
	},
	{
		itemUid: U.target,
		kind: "swap",
	},
])("uses ordinary $kind when dropping onto a Space-producing owner", ({ itemUid, kind }) =>
	Effect.gen(function* () {
		const fixture = yield* createDropFixtureFx(portalConfig),
			source = fixture.spawnFn(itemUid, 0),
			target = fixture.spawnFn(P.portal, 1);
		const { result } = fixture.dropFn({
			kind: "exact",
			source: exactReferenceFn(source),
			target: {
				kind: "slot",
				location: target.location,
				occupant: {
					itemId: target.id,
					revision: target.revision,
				},
			},
		});
		expect(result.kind).toBe(kind);
		const { state } = fixture.readCheckpointFn();
		expect(state.currentSpace).toBe(source.location.space);
		expect(state.items.every(({ location }) => location.space === source.location.space)).toBe(
			true,
		);
		expect(state.spaces).toHaveLength(1);
	}),
);
