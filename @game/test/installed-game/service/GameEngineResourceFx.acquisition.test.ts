import { describe, expect, it, vi } from "vitest";
import { Deferred, Effect } from "effect";
import { type InstalledGameEngineResource } from "~/installed-game/type/InstalledGameEngineResource";

import { createHarness, makeResource } from "./GameEngineResourceFx.test/fixture";

describe("GameEngineResourceFx / open ordering", () => {
	it("saves an active different-package resource before opening its successor", async () => {
		const order: Array<string> = [];
		const firstResource = makeResource({
			packageId: "package:first",
			disposeFx: Effect.sync(() => order.push("release:first")),
		});
		const secondResource = makeResource({
			packageId: "package:second",
		});
		const createResourceFx = vi.fn((packageId: string) =>
			Effect.sync(() => {
				order.push(`create:${packageId}`);
				return packageId === "package:first" ? firstResource : secondResource;
			}),
		);
		const harness = createHarness(createResourceFx);
		await expect(harness.open("package:first")).resolves.toBe(firstResource);
		await expect(harness.open("package:first")).resolves.toBe(firstResource);

		await expect(harness.open("package:second")).resolves.toBe(secondResource);
		expect(order).toEqual([
			"create:package:first",
			"release:first",
			"create:package:second",
		]);
	});

	it("closes an open admitted before close and refuses every open admitted after it", async () => {
		const creation = Effect.runSync(Deferred.make<void>());
		const saved = vi.fn();
		const resource = makeResource({
			packageId: "package:queued",
			disposeFx: Effect.sync(saved),
		});
		const createResourceFx = vi.fn(
			(): Effect.Effect<InstalledGameEngineResource> =>
				Deferred.await(creation).pipe(Effect.as(resource)),
		);
		const harness = createHarness(createResourceFx);
		const opening = harness.open("package:queued");
		await vi.waitFor(() => expect(createResourceFx).toHaveBeenCalledOnce());
		const closing = harness.close();
		await expect(harness.open("package:late")).rejects.toThrow("closed");

		Effect.runSync(Deferred.succeed(creation, undefined));
		await expect(opening).resolves.toBe(resource);
		await expect(closing).resolves.toEqual({
			type: "ended",
		});
		expect(saved).toHaveBeenCalledOnce();
		expect(createResourceFx).toHaveBeenCalledOnce();
		expect(harness.current()._tag).toBe("Closed");
		await expect(harness.open("package:queued")).rejects.toThrow("closed");
	});
});
