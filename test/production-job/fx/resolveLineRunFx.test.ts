import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { resolveLineRunFx } from "~/production-job/fx/resolveLineRunFx";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { resolveProductionDurationFx } from "~/production/fx/resolveProductionDurationFx";
import {
	lineRunInfluences,
	lineRunRuntime,
	lineRunTestConfig,
} from "~test/production-job/support/lineRunTestRuntime";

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
	it("stacks active duration changes and rounds the total to the nearest millisecond while preserving rule vetoes", () => {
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
			runtimeMs: 267,
		});
		expect(allowed.plan?.runtimeMs).toBe(267);
		expect(blocked).toMatchObject({
			available: false,
			ready: false,
			runtimeMs: 267,
		});
		expect(blocked.plan).toBeUndefined();
		expect(blocked.availability).toMatchObject({
			active: false,
			hint: "Remove the blocker.",
			ruleSetUid: "ruleset:ready",
		});
		expect(
			blockedRuntime.items.filter(({ location }) => location.scope === "input"),
		).toHaveLength(3);
		const durationFx = (durationMs: number, influenceUids: readonly string[]) =>
			resolveProductionDurationFx({
				definitions: lineRunTestConfig.items.workshop,
				value: {
					base: durationMs,
					influences: lineRunInfluences.filter(({ uid }) => influenceUids.includes(uid)),
				},
				runtime,
			}).pipe(Effect.provideService(GameConfigFx, prepareGameConfigFn(lineRunTestConfig)));
		// Valid instant work stays instant even when a separate product of factors would overflow.
		expect(
			Effect.runSync(
				durationFx(0, [
					"influence:extreme-a",
					"influence:extreme-b",
				]),
			),
		).toBe(0);
		expect(
			Effect.runSync(
				durationFx(1000, [
					"influence:subtract",
				]),
			),
		).toBe(0);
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
			runtimeMs: 1101,
		});
		expect(result.plan).toBeUndefined();
	});
});
