import { timeConditions } from "~test/condition/support/timeConditions";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { createMemoryProjectRepositoryFx } from "~studio/project-authoring/fx/createMemoryProjectRepositoryFx";
import {
	studioTestPayload,
	StudioTestUids as U,
} from "~test/project-authoring/support/studioTestPayload";
import type { InteractionBranchSchema } from "~/item-apply-receive/schema/InteractionBranchSchema";

it("saves direct Dragged transport but rejects Target Self entering its own Inventory", async () => {
	const source = structuredClone(studioTestPayload.config);
	const transport = {
		type: "sequence",
		outcome: [
			{
				type: "item",
				subject: "self",
				placement: "drop",
				destination: {
					type: "inventory",
					owner: "interaction-target",
					spaceUid: source.spaces[0].uid,
				},
			},
		],
	} satisfies InteractionBranchSchema.Type;
	const interaction = {
		uid: 2001,
		on: "apply",
		selector: {
			type: "item",
			itemUid: 2002,
		},
		dragged: transport,
	} as const;
	const config = GameConfigSchema.parse({
		...source,
		items: {
			...source.items,
			[U.water]: {
				...source.items[U.water],
				interactions: [
					interaction,
				],
			},
			[2002]: {
				...source.items[U.water],
				uid: 2002,
				...timeConditions({
					daytime: 2003,
					daytimeRuleSet: 2004,
					nighttime: 2005,
					nighttimeRuleSet: 2006,
				}),
				title: "Receiver",
			},
		},
	});
	const repository = await Effect.runPromise(
		createMemoryProjectRepositoryFx({
			projects: [],
		}),
	);
	const saved = await Effect.runPromise(
		repository.createProjectFx({
			...studioTestPayload,
			config,
			version: {
				major: 1,
				minor: 0,
			},
		}),
	);
	expect(saved.config.itemById.get(U.water)?.interactions?.[0].dragged).toEqual(transport);
	await expect(
		Effect.runPromise(
			repository.upsertItemFx({
				projectId: saved.projectId,
				expectedRevision: saved.revision,
				item: {
					...config.items[U.water],
					interactions: [
						{
							...interaction,
							receiver: transport,
						},
					],
				},
			}),
		),
	).rejects.toThrow('"receiver","outcome",0,"destination","owner"');
	expect(await Effect.runPromise(repository.readProjectFx(saved.projectId))).toEqual(saved);
});
