import { readLineExecutionUidFn } from "~/line-execution/fn/readLineExecutionUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect, Result } from "effect";
import { describe, expect, it } from "vitest";

import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { checkRuntimeFx } from "~/game-runtime/fx/checkRuntimeFx";
import { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { applyInputMaterialReserveRunPlanFx } from "~/production-input/fx/applyInputMaterialReserveRunPlanFx";
import { readInputRunItemFx } from "~/production-input/fx/readInputRunItemFx";
import { createReserveFixtureFn } from "./applyInputMaterialReserveRunPlanFx.test/fixture";

const runReserveFn = ({
	runtime,
	plan,
}: Pick<applyInputMaterialReserveRunPlanFx.Props, "runtime" | "plan">) => {
	let revisions = 0;
	const result = Effect.runSync(
		Effect.result(
			applyInputMaterialReserveRunPlanFx({
				jobId: "job",
				ownerItemId: "owner",
				executionUid: readLineExecutionUidFn({
					type: "production",
					uid: "line:reserve",
				}),
				inputIndex: 0,
				plan,
				runtime,
			}),
		).pipe(
			Effect.provideService(
				RuntimeIdentityFx,
				Effect.sync(() => `reserve:${++revisions}`),
			),
		),
	);
	return {
		result,
		revisions,
	};
};

describe("applyInputMaterialReserveRunPlanFx", () => {
	it("reserves in allocation revision order without mutating the source or passive item state", () => {
		const fixture = createReserveFixtureFn();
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
		const { result, revisions } = runReserveFn({
			runtime: fixture.runtime,
			plan: {
				...fixture.plan,
				item: [
					{
						itemId: "material:2",
					},
					{
						itemId: "material:0",
					},
					{
						itemId: "material:1",
					},
				],
			},
		});
		expect(Result.isSuccess(result)).toBe(true);
		if (Result.isFailure(result)) throw result.failure;
		expect(revisions).toBe(3);
		expect(result.success).toEqual({
			...fixture.runtime,
			items: [
				fixture.runtime.items[0],
				{
					...fixture.materials[0],
					revision: "revision:reserve:2",
					location: {
						scope: "reserved",
						jobId: "job",
						inputIndex: 0,
					},
				},
				{
					...fixture.materials[1],
					revision: "revision:reserve:3",
					location: {
						scope: "reserved",
						jobId: "job",
						inputIndex: 0,
					},
				},
				{
					...fixture.materials[2],
					revision: "revision:reserve:1",
					location: {
						scope: "reserved",
						jobId: "job",
						inputIndex: 0,
					},
				},
				fixture.runtime.items[4],
			],
		});
		expect(result.success.items[0]).toBe(fixture.runtime.items[0]);
		expect(result.success.items[4]).toBe(fixture.runtime.items[4]);
		expect(result.success.jobs).toBe(fixture.runtime.jobs);
		expect(result.success.defaultProductionByOwnerItemId).toBe(
			fixture.runtime.defaultProductionByOwnerItemId,
		);
		expect(fixture.runtime).toEqual(before);
		RuntimeSchema.parse(result.success);
		expect(
			Effect.runSync(
				checkRuntimeFx({
					runtime: result.success,
				}).pipe(Effect.provideService(GameConfigFx, fixture.config)),
			).issues,
		).toEqual([]);
	});

	it("rejects a repeated allocation from the current draft before a later missing identity", () => {
		const fixture = createReserveFixtureFn();
		const before = structuredClone(fixture.runtime);
		const { result, revisions } = runReserveFn({
			runtime: fixture.runtime,
			plan: {
				...fixture.plan,
				item: [
					{
						itemId: "material:0",
					},
					{
						itemId: "material:0",
					},
					{
						itemId: "missing",
					},
				],
			},
		});
		expect(result).toMatchObject({
			_tag: "Failure",
			failure: {
				_tag: "InputRunPlanInvalidError",
				ownerItemId: "owner",
				executionUid: readLineExecutionUidFn({
					type: "production",
					uid: "line:reserve",
				}),
				inputIndex: 0,
				itemId: "material:0",
			},
		});
		expect(revisions).toBe(1);
		expect(fixture.runtime).toEqual(before);
	});

	it.each([
		{
			name: "missing identity",
			location: undefined,
			error: "ItemNotFoundError",
		},
		{
			name: "scope",
			location: {
				scope: "board",
				space: readSpaceInstanceIdFn({
					spaceUid: "home",
				}),
				position: {
					x: 4,
					y: 0,
				},
			},
			error: "InputRunPlanInvalidError",
		},
		{
			name: "owner",
			location: {
				scope: "input",
				ownerItemId: "other",
				executionUid: readLineExecutionUidFn({
					type: "production",
					uid: "line:reserve",
				}),
				inputIndex: 0,
			},
			error: "InputRunPlanInvalidError",
		},
		{
			name: "line",
			location: {
				scope: "input",
				ownerItemId: "owner",
				executionUid: readLineExecutionUidFn({
					type: "production",
					uid: "other",
				}),
				inputIndex: 0,
			},
			error: "InputRunPlanInvalidError",
		},
		{
			name: "slot",
			location: {
				scope: "input",
				ownerItemId: "owner",
				executionUid: readLineExecutionUidFn({
					type: "production",
					uid: "line:reserve",
				}),
				inputIndex: 1,
			},
			error: "InputRunPlanInvalidError",
		},
	] satisfies {
		name: string;
		location: RuntimeSchema.Type["items"][number]["location"] | undefined;
		error: string;
	}[])("keeps canonical $name failure before later allocations", ({ location, error }) => {
		const fixture = createReserveFixtureFn();
		const runtime = {
			...fixture.runtime,
			items: fixture.runtime.items.flatMap((item) => {
				if (item.id !== "material:0")
					return [
						item,
					];
				if (location === undefined) return [];
				return [
					{
						...item,
						location,
					},
				];
			}),
		};
		const before = structuredClone(runtime);
		const read = Effect.runSync(
			Effect.result(
				readInputRunItemFx({
					ownerItemId: "owner",
					executionUid: readLineExecutionUidFn({
						type: "production",
						uid: "line:reserve",
					}),
					inputIndex: 0,
					itemId: "material:0",
					runtime,
				}),
			),
		);
		const { result, revisions } = runReserveFn({
			runtime,
			plan: fixture.plan,
		});
		expect(result).toEqual(read);
		expect(result).toMatchObject({
			_tag: "Failure",
			failure: {
				_tag: error,
				itemId: "material:0",
			},
		});
		expect(revisions).toBe(0);
		expect(runtime).toEqual(before);
	});
});
