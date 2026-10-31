import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { resolveLineRunFx } from "~/production-line/fx/resolveLineRunFx";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import {
	lineRunRuntime,
	lineRunTestConfig,
} from "~test/production-line/support/lineRunTestRuntime";

const resolveFx = (runtime: ReturnType<typeof lineRunRuntime>) => {
	return resolveLineRunFx({
		ownerItemId: "runtime:workshop",
		lineUid: "line:workshop:build",
		runtime,
	}).pipe(Effect.provideService(GameConfigFx, prepareGameConfigFn(lineRunTestConfig)));
};

describe("resolveLineRunFx", () => {
	it("applies explicit vetoes to ready work without changing its base duration or material", () => {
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
			show: true,
			enable: true,
			ready: true,
			runtimeMs: 1000,
		});
		expect(allowed.plan?.runtimeMs).toBe(1000);
		expect(blocked).toMatchObject({
			show: false,
			enable: false,
			ready: false,
			runtimeMs: 1000,
		});
		expect(blocked.plan).toBeUndefined();
		expect(blocked.availability.veto).toMatchObject({
			active: true,
			hint: "Remove the blocker.",
			ruleSetUid: "ruleset:blocker",
		});
		expect(
			blockedRuntime.items.filter(({ location }) => location.scope === "input"),
		).toHaveLength(3);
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
			show: false,
			enable: false,
			ready: false,
		});
		expect(result.plan).toBeUndefined();
	});
});
