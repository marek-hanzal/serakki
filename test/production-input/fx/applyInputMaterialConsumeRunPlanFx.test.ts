import { readLineExecutionUidFn } from "~/line-execution/fn/readLineExecutionUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { checkRuntimeFx } from "~/game-runtime/fx/checkRuntimeFx";
import { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { applyInputMaterialConsumeRunPlanFx } from "~/production-input/fx/applyInputMaterialConsumeRunPlanFx";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { createConsumeFixtureFn } from "./applyInputMaterialConsumeRunPlanFx.test/fixture";

it("consumes leaves in allocation revision order with exact Default cleanup and immutable input", () => {
	const fixture = createConsumeFixtureFn();
	RuntimeSchema.parse(fixture.inputRuntime);
	expect(
		Effect.runSync(
			checkRuntimeFx({
				runtime: fixture.inputRuntime,
			}).pipe(Effect.provideService(GameConfigFx, fixture.config)),
		).issues,
	).toEqual([]);
	// Start inserts its provisional Job before moving materials; that intermediate is unpublished.
	const before = structuredClone(fixture.runtime);
	let revisions = 0;
	const result = Effect.runSync(
		applyInputMaterialConsumeRunPlanFx({
			jobId: fixture.job.id,
			ownerItemId: fixture.owner.id,
			executionUid: readLineExecutionUidFn({
				type: "production",
				uid: fixture.job.lineUid,
			}),
			inputIndex: 0,
			plan: fixture.plan,
			runtime: fixture.runtime,
		}).pipe(
			Effect.provideService(GameConfigFx, fixture.config),
			Effect.provideService(
				RuntimeIdentityFx,
				Effect.sync(() => `consume:${++revisions}`),
			),
		),
	);
	expect(revisions).toBe(3);
	expect(result).toEqual({
		runtime: {
			...fixture.runtime,
			defaultProductionByOwnerItemId: {
				owner: "line:workshop:build",
			},
			items: [
				fixture.owner,
				...fixture.materials.map((item, index) => ({
					...item,
					revision: `revision:consume:${
						[
							2,
							3,
							1,
						][index]
					}`,
					location: {
						scope: "job",
						jobId: fixture.job.id,
						inputIndex: 0,
					},
				})),
				fixture.unrelated,
			],
		},
		events: fixture.plan.item.map(({ itemId }) => ({
			type: "item:consumed",
			space: readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
			sourceItemId: itemId,
			itemUid: "water",
			sourceLocation: {
				scope: "input",
				ownerItemId: fixture.owner.id,
				executionUid: readLineExecutionUidFn({
					type: "production",
					uid: fixture.job.lineUid,
				}),
				inputIndex: 0,
			},
		})),
	});
	expect(result.runtime.items[0]).toBe(fixture.owner);
	expect(result.runtime.items[4]).toBe(fixture.unrelated);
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
