import { Context, Effect, Exit, Layer } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { expect, it } from "vitest";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";

const HostResource = Context.Service<object>("RendererRuntime.registry-test.resource");

it("rejects a host that publishes another Atom registry and rolls back its admitted resources", async () => {
	const decoyRegistry = AtomRegistry.make();
	let released = 0;
	const layer = Layer.mergeAll(
		Layer.succeed(AtomRegistry.AtomRegistry, decoyRegistry),
		Layer.effect(
			HostResource,
			Effect.acquireRelease(Effect.succeed({}), () =>
				Effect.sync(() => {
					released += 1;
				}),
			),
		),
	);
	Effect.runSync(RendererRuntime.installFx(layer));
	const result = await RendererRuntime.runPromiseExit(HostResource);
	if (!Exit.isFailure(result)) throw new Error("A second process registry was admitted");
	expect(String(result.cause)).toContain("must use the process Atom registry");
	expect(released).toBe(1);
	await RendererRuntime.dispose();
	expect(released).toBe(1);
	decoyRegistry.dispose();
});
