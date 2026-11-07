import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { checkRuntimeFx } from "~/game-runtime/fx/checkRuntimeFx";
import { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { applyLineInputsFx } from "~/production-input/fx/applyLineInputsFx";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { createConsumeFixtureFn } from "./applyLineInputsFx.test/fixture";

it("retires leaves in allocation order with exact terminal facts, Default cleanup and immutable input", () => {
	const fixture = createConsumeFixtureFn();
	RuntimeSchema.parse(fixture.inputRuntime);
	expect(
		Effect.runSync(
			checkRuntimeFx({
				runtime: fixture.inputRuntime,
			}).pipe(Effect.provideService(GameConfigFx, fixture.config)),
		).issues,
	).toEqual([]);
	// Start inserts its provisional Job before paying inputs; that intermediate is unpublished.
	const before = structuredClone(fixture.runtime);
	let revisions = 0;
	const result = Effect.runSync(
		applyLineInputsFx({
			lines: [
				{
					ownerItemId: fixture.owner.id,
					productionUid: fixture.job.productionUid,
					input: [
						fixture.plan,
					],
				},
			],
			runtime: fixture.runtime,
		}).pipe(
			Effect.provideService(GameConfigFx, fixture.config),
			Effect.provideService(
				RuntimeIdentityFx,
				Effect.sync(() => `consume:${++revisions}`),
			),
		),
	);
	expect(revisions).toBe(0);
	expect(result).toEqual({
		runtime: {
			...fixture.runtime,
			defaultProductionByOwnerItemId: {
				owner: "line:workshop:build",
			},
			items: [
				fixture.owner,
				fixture.unrelated,
			],
		},
		facts: fixture.plan.item.flatMap(({ itemId }) => [
			{
				type: "item:removed",
				snapshot: fixture.materials.find((item) => item.id === itemId),
			},
			{
				type: "item:consumed",
				space: readSpaceInstanceIdFn({
					spaceUid: "home",
				}),
				sourceItemId: itemId,
				itemUid: "water",
				sourceLocation: fixture.materials.find((item) => item.id === itemId)?.location,
			},
		]),
	});
	expect(result.runtime.items[0]).toBe(fixture.owner);
	expect(result.runtime.items[1]).toBe(fixture.unrelated);
	expect(result.runtime.items).not.toBe(fixture.runtime.items);
	expect(result.runtime.jobs).toBe(fixture.runtime.jobs);
	expect(result.runtime.jobQueue).toBe(fixture.runtime.jobQueue);
	expect(result.runtime.spaceUidByInstance).toBe(fixture.runtime.spaceUidByInstance);
	expect(fixture.runtime).toEqual(before);
	RuntimeSchema.parse(result.runtime);
	expect(
		Effect.runSync(
			checkRuntimeFx({
				runtime: result.runtime,
			}).pipe(Effect.provideService(GameConfigFx, fixture.config)),
		).issues,
	).toEqual([]);
});
