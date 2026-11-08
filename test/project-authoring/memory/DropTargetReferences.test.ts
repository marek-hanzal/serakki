import { Effect } from "effect";
import { expect, it } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { createMemoryProjectRepositoryFx } from "~/project-authoring/fx/createMemoryProjectRepositoryFx";
import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";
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
		uid: "transport",
		on: "apply",
		selector: {
			type: "item",
			itemUid: "receiver",
		},
		dragged: transport,
	} as const;
	const config = GameConfigSchema.parse({
		...source,
		items: {
			...source.items,
			water: {
				...source.items.water,
				interactions: [
					interaction,
				],
			},
			receiver: {
				...source.items.water,
				uid: "receiver",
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
	expect(saved.config.itemById.get("water")?.interactions?.[0].dragged).toEqual(transport);
	await expect(
		Effect.runPromise(
			repository.upsertItemFx({
				projectId: saved.projectId,
				expectedRevision: saved.revision,
				item: {
					...config.items.water,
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
