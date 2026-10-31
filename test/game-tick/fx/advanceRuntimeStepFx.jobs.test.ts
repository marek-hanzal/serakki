import { readLineExecutionUidFn } from "~/line-execution/fn/readLineExecutionUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { expect, it } from "vitest";

import { useGameFx } from "~test/support/useGameFx";
import { advanceRuntimeStepFx } from "~/game-tick/fx/advanceRuntimeStepFx";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { projectCommittedEngineFactsFn } from "~/game-event/fn/projectCommittedEngineFactsFn";
import { config, runtimeFn } from "./advanceRuntimeStepFx.jobs.test/fixtures";

it("bounds item and job collection work for an immutable busy step while preserving owners and job order", () => {
	const runtime = runtimeFn(150);
	let reads = 0;
	let itemReads = 0;
	for (const job of runtime.jobs) Object.freeze(job);
	Object.freeze(runtime.jobs);
	for (const item of runtime.items) {
		Object.freeze(item.location);
		Object.freeze(item);
	}
	Object.freeze(runtime.items);
	// Replacement arrays must remain observable or their later full scans would disappear.
	const observeArrayFn = <Value>(values: Value[]): Value[] =>
		new Proxy(values, {
			get(target, key, receiver) {
				if (key === "map")
					return <Output>(
						mapFn: (value: Value, index: number, array: Value[]) => Output,
					) => {
						reads += target.length;
						return observeArrayFn(target.map(mapFn));
					};
				if (typeof key === "string" && /^\d+$/.test(key)) reads++;
				return Reflect.get(target, key, receiver);
			},
		});
	runtime.jobs = observeArrayFn(runtime.jobs);
	runtime.items = new Proxy(runtime.items, {
		get(target, key, receiver) {
			if (typeof key === "string" && /^\d+$/.test(key)) itemReads++;
			return Reflect.get(target, key, receiver);
		},
	});
	Object.freeze(runtime);
	const result = Effect.runSync(
		advanceRuntimeStepFx(runtime).pipe(
			useGameFx({
				config,
			}),
		),
	);
	const stepReads = reads;
	const stepItemReads = itemReads;
	expect(result.runtime.jobs).toEqual(
		runtime.jobs.map((job) => ({
			...job,
			remainingMs: 499900,
		})),
	);
	expect(result.runtime.items).toBe(runtime.items);
	expect(result.runtime.jobQueue).toBe(runtime.jobQueue);
	expect(result.facts).toEqual([]);
	expect(stepReads).toBeLessThanOrEqual(10 * runtime.jobs.length);
	expect(stepItemReads).toBeLessThanOrEqual(8 * runtime.items.length);
});

it("completes tied jobs by stable ID before redispatching pending work in persisted queue order", () => {
	const runtime = runtimeFn(2);
	runtime.jobs = runtime.jobs
		.map((job) => ({
			...job,
			remainingMs: 100,
		}))
		.reverse();
	runtime.jobQueue = [
		1,
		0,
	].map((index) => ({
		id: `request:${index}`,
		ownerItemId: `owner:${index}`,
		executionUid: readLineExecutionUidFn({
			type: "production",
			uid: "line:workshop:build",
		}),
	}));
	let identity = 0;
	const result = Effect.runSync(
		advanceRuntimeStepFx(runtime).pipe(
			useGameFx({
				config,
			}),
			Effect.provideService(
				RuntimeIdentityFx,
				Effect.sync(() => `step:${++identity}`),
			),
		),
	);
	expect(result.runtime.jobQueue).toEqual([]);
	expect(
		result.runtime.jobs.map((job) => ({
			owner: job.ownerItemId,
			remainingMs: job.remainingMs,
		})),
	).toEqual([
		{
			owner: "owner:1",
			remainingMs: 500000,
		},
		{
			owner: "owner:0",
			remainingMs: 500000,
		},
	]);
	const completed = [
		0,
		1,
	].map((index) => ({
		type: "job:completed",
		space: readSpaceInstanceIdFn({
			spaceUid: "home",
		}),
		jobId: `job:${index}`,
		ownerItemId: `owner:${index}`,
		itemUid: "workshop",
		executionUid: readLineExecutionUidFn({
			type: "production",
			uid: "line:workshop:build",
		}),
	}));
	const admitted = result.runtime.jobs.map((job) => ({
		type: "job:admitted",
		space: readSpaceInstanceIdFn({
			spaceUid: "home",
		}),
		jobId: job.id,
		ownerItemId: job.ownerItemId,
		itemUid: "workshop",
		executionUid: readLineExecutionUidFn({
			type: "production",
			uid: job.lineUid,
		}),
	}));
	expect(result.facts).toEqual([
		...completed,
		...admitted,
	]);
	expect(
		projectCommittedEngineFactsFn({
			previousRuntime: runtime,
			runtime: result.runtime,
			facts: result.facts,
		}),
	).toEqual([
		...completed,
		...admitted.map((fact) => ({
			...fact,
			type: "job:started",
		})),
	]);
	expect(runtime.jobs.map((job) => job.remainingMs)).toEqual([
		100,
		100,
	]);
});
