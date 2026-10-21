// @vitest-environment jsdom
import { scheduleTask } from "@effect/atom-react";
import { Effect } from "effect";
import { afterEach, describe, expect, it } from "vitest";
import { CheatAvailabilityAtom } from "~/application-settings/atom/CheatAvailabilityAtom";
import { applyCheatAvailabilityFx } from "~/application-settings/fx/applyCheatAvailabilityFx";
import { awaitCheatAvailabilityFx } from "~/application-settings/fx/awaitCheatAvailabilityFx";

import * as AtomRegistry from "effect/reactivity/AtomRegistry";

const registries: AtomRegistry.AtomRegistry[] = [];

afterEach(() => {
	for (const registry of registries.splice(0)) registry.dispose();
});

describe("Cheat availability Atom", () => {
	it("completes first readiness even when applying unchanged availability", async () => {
		const registry = AtomRegistry.make({
			defaultIdleTTL: 400,
			scheduleTask,
		});
		registries.push(registry);
		const unchangedAvailability = registry.get(CheatAvailabilityAtom);
		let ready = false;
		const readiness = Effect.runPromise(awaitCheatAvailabilityFx).then(() => {
			ready = true;
		});
		await Promise.resolve();
		expect(ready).toBe(false);
		Effect.runSync(
			applyCheatAvailabilityFx(unchangedAvailability).pipe(
				Effect.provideService(AtomRegistry.AtomRegistry, registry),
			),
		);
		await readiness;
		expect(ready).toBe(true);
	});
});
