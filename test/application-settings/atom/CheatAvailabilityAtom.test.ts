// @vitest-environment jsdom
import { scheduleTask } from "@effect/atom-react";
import { Effect } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CheatAvailabilityAtom } from "~/application-settings/atom/CheatAvailabilityAtom";
import { applyCheatAvailabilityFx } from "~/application-settings/fx/applyCheatAvailabilityFx";
import { awaitCheatAvailabilityFx } from "~/application-settings/fx/awaitCheatAvailabilityFx";

import * as Atom from "effect/reactivity/Atom";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";

const registries: AtomRegistry.AtomRegistry[] = [];

afterEach(() => {
	for (const registry of registries.splice(0)) registry.dispose();
});

describe("Cheat availability Atom", () => {
	it("completes readiness on the first apply and publishes changed values only", async () => {
		const registry = AtomRegistry.make({
			defaultIdleTTL: 400,
			scheduleTask,
		});
		registries.push(registry);
		const published: boolean[] = [];
		expect(registry.get(CheatAvailabilityAtom)).toBe(false);
		const unsubscribe = registry.subscribe(CheatAvailabilityAtom, (available) => {
			published.push(available);
		});
		let ready = false;
		const readiness = Effect.runPromise(awaitCheatAvailabilityFx).then(() => {
			ready = true;
		});

		await Promise.resolve();
		expect(ready).toBe(false);
		Effect.runSync(
			applyCheatAvailabilityFx(false).pipe(
				Effect.provideService(AtomRegistry.AtomRegistry, registry),
			),
		);
		await readiness;
		expect(ready).toBe(true);
		expect(published).toEqual([]);

		Effect.runSync(
			applyCheatAvailabilityFx(true).pipe(
				Effect.provideService(AtomRegistry.AtomRegistry, registry),
			),
		);
		Effect.runSync(
			applyCheatAvailabilityFx(true).pipe(
				Effect.provideService(AtomRegistry.AtomRegistry, registry),
			),
		);
		await vi.waitFor(() =>
			expect(published).toEqual([
				true,
			]),
		);
		expect(
			Effect.runSync(
				Atom.get(CheatAvailabilityAtom).pipe(
					Effect.provideService(AtomRegistry.AtomRegistry, registry),
				),
			),
		).toBe(true);

		unsubscribe();
	});
});
