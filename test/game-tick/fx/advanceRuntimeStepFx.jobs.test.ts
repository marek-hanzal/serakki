import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { expect, it } from "vitest";

import { useGameFx } from "~test/support/useGameFx";
import { advanceRuntimeStepFx } from "~/game-tick/fx/advanceRuntimeStepFx";
import { projectCommittedEngineFactsFn } from "~/game-event/fn/projectCommittedEngineFactsFn";
import { config, jobFn, runtimeFn } from "./advanceRuntimeStepFx.jobs.test/fixtures";

it("advances an immutable multi-job step while preserving owners and job order", () => {
	const runtime = runtimeFn(3);
	for (const job of runtime.jobs) Object.freeze(job);
	Object.freeze(runtime.jobs);
	for (const item of runtime.items) {
		Object.freeze(item.location);
		Object.freeze(item);
	}
	Object.freeze(runtime.items);
	Object.freeze(runtime);
	const result = Effect.runSync(
		advanceRuntimeStepFx(runtime).pipe(
			useGameFx({
				config,
			}),
		),
	);
	expect(result.runtime.jobs).toEqual(
		runtime.jobs.map((job) => ({
			...job,
			remainingMs: 499900,
		})),
	);
	expect(result.runtime.items).toBe(runtime.items);
	expect(result.facts).toEqual([]);
});

it("completes tied jobs by stable ID without implicitly starting any future work", () => {
	const identities = [
		"A",
		"a",
		"a0",
		"a10",
		"a2",
		"chair",
		"desk",
		"e\u0301",
		"é",
		"𐀀",
		"🧪",
		"\uE000",
	];
	const runtime = runtimeFn(identities.length);
	runtime.jobs = identities
		.map((id, index) => ({
			...jobFn(index, 100),
			id,
		}))
		.reverse();

	const result = Effect.runSync(
		advanceRuntimeStepFx(runtime).pipe(
			useGameFx({
				config,
			}),
		),
	);
	expect(result.runtime.jobs).toEqual([]);
	const completed = identities.map((jobId, index) => ({
		type: "job:completed",
		space: readSpaceInstanceIdFn({
			spaceUid: "home",
		}),
		jobId,
		ownerItemId: `owner:${index}`,
		itemUid: "workshop",
		productionUid: "line:workshop:build",
	}));
	expect(result.facts).toEqual(completed);
	expect(
		projectCommittedEngineFactsFn({
			previousRuntime: runtime,
			runtime: result.runtime,
			facts: result.facts,
		}),
	).toEqual(completed);
	expect(runtime.jobs.map((job) => job.remainingMs)).toEqual(identities.map(() => 100));
});
