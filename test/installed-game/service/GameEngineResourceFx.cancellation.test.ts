import { Cause, Effect, Exit, Fiber, Scope, Tracer } from "effect";
import { expect, it, vi } from "vitest";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { createHarness, makeResource } from "./GameEngineResourceFx.test/fixture";

it("discards a successfully created resource when cancellation precedes acquisition settlement", async () => {
	const discardFn = vi.fn();
	const resource = makeResource({
		packageId: "package:factory-handoff",
		disposeWithoutSaveFx: Effect.sync(discardFn),
	});
	let acquisitionFiber: Fiber.Fiber<unknown, unknown> | undefined;
	let interrupted = false;
	const createResourceFx = Effect.fn("test.createResourceFx")(() => Effect.succeed(resource));
	const harness = createHarness(createResourceFx);
	const service = await harness.runtime.runPromise(GameEngineResourceFx);
	const scope = Effect.runSync(Scope.make());
	const tracer = Tracer.make({
		span(options) {
			if (options.name === "GameEngineAcquisitionFx.runAcquisitionFx") {
				acquisitionFiber = Fiber.getCurrent();
			}
			const span = new Tracer.NativeSpan(options);
			const endFn = span.end.bind(span);
			span.end = (endTime, exit) => {
				endFn(endTime, exit);
				if (
					!interrupted &&
					options.name === "test.createResourceFx" &&
					Exit.isSuccess(exit)
				) {
					interrupted = true;
					// Cancel the supervisor, even when the factory runs in its own child.
					acquisitionFiber?.interruptUnsafe();
				}
			};
			return span;
		},
	});
	try {
		const exit = await Effect.runPromiseExit(
			service
				.acquireLeaseFx({
					packageId: "package:factory-handoff",
				})
				.pipe(
					Effect.provideService(Scope.Scope, scope),
					Effect.provideService(Tracer.Tracer, tracer),
				),
		);
		await Effect.runPromise(Scope.close(scope, Exit.void));
		expect(interrupted).toBe(true);
		expect(Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause)).toBe(true);
		expect(discardFn).toHaveBeenCalledOnce();
		expect(await harness.current()).toBeNull();
	} finally {
		await Effect.runPromise(Scope.close(scope, Exit.void));
	}
});
