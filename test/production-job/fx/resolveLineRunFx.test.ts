import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { resolveLineRunFx } from "~/production-job/fx/resolveLineRunFx";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { lineRunRuntime, lineRunTestConfig } from "~test/production-job/support/lineRunTestRuntime";

const resolveFx = (runtime: ReturnType<typeof lineRunRuntime>) => {
	return resolveLineRunFx({
		ownerItemId: "runtime:workshop",
		executionUid: readItemLineUseUidFn({
			type: "production",
			uid: "line:workshop:build",
		}),
		runtime,
	}).pipe(Effect.provideService(GameConfigFx, prepareGameConfigFn(lineRunTestConfig)));
};

describe("resolveLineRunFx", () => {
	it("reads fixed duration without weakening rule vetoes", () => {
		const runtime = lineRunRuntime({
			permit: true,
			water: 3,
		});
		const allowed = Effect.runSync(resolveFx(runtime));
		const blockedRuntime = lineRunRuntime({
			permit: true,
			blocker: true,
			water: 3,
		});
		const blocked = Effect.runSync(resolveFx(blockedRuntime));
		expect(allowed).toMatchObject({
			available: true,
			ready: true,
			runtimeMs: 1000,
		});
		expect(allowed.plan?.runtimeMs).toBe(1000);
		expect(blocked).toMatchObject({
			available: false,
			ready: false,
			runtimeMs: 1000,
		});
		expect(blocked.plan).toBeUndefined();
		expect(blocked.availability).toMatchObject({
			active: false,
			hint: "Remove the blocker.",
			ruleSetUid: "ruleset:ready",
		});
		expect(blockedRuntime.items.filter(({ item }) => item.uid === "water")).toHaveLength(3);
	});

	it("forces nested rule queries to use the explicit snapshot", () => {
		const explicitRuntime = lineRunRuntime({
			water: 3,
		});
		const conflictingOuterRuntime = lineRunRuntime({
			permit: true,
			water: 3,
		});
		const result = Effect.runSync(
			resolveFx(explicitRuntime).pipe(
				Effect.provideService(RuntimeFx, {
					read: Effect.succeed(conflictingOuterRuntime),
				}),
			),
		);

		expect(result).toMatchObject({
			available: false,
			ready: false,
			runtimeMs: 1000,
		});
		expect(result.plan).toBeUndefined();
	});
});
