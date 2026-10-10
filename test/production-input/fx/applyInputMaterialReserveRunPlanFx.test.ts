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
				lineUid: "line:reserve",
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
		expect(result.success.defaultLineByOwnerItemId).toBe(
			fixture.runtime.defaultLineByOwnerItemId,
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
				lineUid: "line:reserve",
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
				space: 0,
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
				lineUid: "line:reserve",
				inputIndex: 0,
			},
			error: "InputRunPlanInvalidError",
		},
		{
			name: "line",
			location: {
				scope: "input",
				ownerItemId: "owner",
				lineUid: "other",
				inputIndex: 0,
			},
			error: "InputRunPlanInvalidError",
		},
		{
			name: "slot",
			location: {
				scope: "input",
				ownerItemId: "owner",
				lineUid: "line:reserve",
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
					lineUid: "line:reserve",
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

	it("reads the first duplicate identity and replaces every matching occurrence", () => {
		const fixture = createReserveFixtureFn();
		const first = fixture.runtime.items[1];
		if (first === undefined) throw new Error("Missing first material.");
		// Malformed duplicate snapshots exercise resolver precedence, never aggregate admission.
		const duplicate = {
			...first,
			remainingUnits: 1,
			revision: "revision:duplicate",
		};
		const runtime = {
			...fixture.runtime,
			items: [
				...fixture.runtime.items,
				duplicate,
			],
		};
		const { result, revisions } = runReserveFn({
			runtime,
			plan: fixture.plan,
		});
		if (Result.isFailure(result)) throw result.failure;
		expect(result.success.items[1]).toEqual({
			...first,
			revision: "revision:reserve:1",
			location: {
				scope: "reserved",
				jobId: "job",
				inputIndex: 0,
			},
		});
		expect(result.success.items.at(-1)).toBe(result.success.items[1]);
		expect(revisions).toBe(3);
		expect(runtime.items.at(-1)).toBe(duplicate);
	});

	it("rejects an invalid first duplicate even when the later occurrence has a valid slot", () => {
		const fixture = createReserveFixtureFn();
		const first = fixture.runtime.items[1];
		if (first === undefined) throw new Error("Missing first material.");
		const runtime = {
			...fixture.runtime,
			items: [
				{
					...first,
					location: {
						scope: "board" as const,
						space: 0,
						position: {
							x: 4,
							y: 0,
						},
					},
				},
				...fixture.runtime.items,
			],
		};
		const { result, revisions } = runReserveFn({
			runtime,
			plan: fixture.plan,
		});
		expect(result).toMatchObject({
			_tag: "Failure",
			failure: {
				_tag: "InputRunPlanInvalidError",
				itemId: first.id,
			},
		});
		expect(revisions).toBe(0);
	});
});
