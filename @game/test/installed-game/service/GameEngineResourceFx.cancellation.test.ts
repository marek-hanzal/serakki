import { Cause, Deferred, Effect, Exit, Fiber, Option, Scope, Tracer } from "effect";
import { expect, it, vi } from "vitest";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { createHarness, makeResource } from "./GameEngineResourceFx.test/fixture";
import { createGameEngineResourceServiceFx } from "~/installed-game/fx/createGameEngineResourceServiceFx";
import { acquireGameEngineResourceFx } from "~/installed-game/fx/acquireGameEngineResourceFx";
import { CriticalGameLifecycleError } from "~/playable-game/error/CriticalGameLifecycleError";

it.each([
	"joining",
	"settled-retirement",
	"settled-scope",
] as const)("preserves a provisional cancellation defect through %s", async (mode) => {
	const defect = new Error("cancelled Game discard defect");
	const started = Deferred.makeUnsafe<void>();
	const finish = Deferred.makeUnsafe<void>();
	const events: string[] = [];
	const hostScope = Scope.makeUnsafe();
	const leaseScope = Scope.makeUnsafe();
	await Effect.runPromise(
		Scope.addFinalizerExit(hostScope, () => Effect.sync(() => events.push("host-released"))),
	);
	const resource = makeResource({
		packageId: "cancelled-game",
		disposeWithoutSaveFx: Effect.sync(() => events.push("discard")).pipe(
			Effect.andThen(Deferred.succeed(started, undefined)),
			Effect.andThen(Deferred.await(finish)),
			Effect.andThen(Effect.die(defect)),
		),
	});
	const service = await Effect.runPromise(
		createGameEngineResourceServiceFx({
			createResourceFx: () => Effect.succeed(resource),
			clearSaveFx: () => Effect.void,
		}).pipe(Effect.provideService(Scope.Scope, hostScope)),
	);
	await Effect.runPromise(
		service
			.acquireLeaseFx({
				packageId: "cancelled-game",
			})
			.pipe(Effect.provideService(Scope.Scope, leaseScope)),
	);
	const cancelled = Effect.runPromiseExit(Scope.close(leaseScope, Exit.void));
	await Effect.runPromise(Deferred.await(started));
	const joining = mode === "joining" ? Effect.runPromiseExit(service.retireFx) : undefined;
	Effect.runSync(Deferred.succeed(finish, undefined));
	expect(Exit.isSuccess(await cancelled)).toBe(true);
	const current = await Effect.runPromiseExit(service.currentFx);
	const retired =
		mode === "settled-retirement"
			? await Effect.runPromiseExit(service.retireFx)
			: await joining;
	const closed = await Effect.runPromiseExit(Scope.close(hostScope, Exit.void));

	for (const exit of retired === undefined
		? [
				closed,
			]
		: [
				retired,
				closed,
			]) {
		expect(Exit.isFailure(exit)).toBe(true);
		if (Exit.isFailure(exit)) {
			expect(exit.cause.reasons).toHaveLength(1);
			expect(Cause.hasDies(exit.cause)).toBe(true);
			expect(Cause.squash(exit.cause)).toBe(defect);
		}
	}
	expect(Exit.isFailure(current)).toBe(true);
	if (Exit.isFailure(current)) {
		const failure = Cause.findErrorOption(current.cause);
		expect(Option.isSome(failure)).toBe(true);
		if (Option.isSome(failure)) expect(failure.value).toBe(resource.getCriticalFailureFn());
	}
	expect(events).toEqual([
		"discard",
		"host-released",
	]);
});

it.each([
	"defect",
	"critical-rejection",
] as const)("retains acquisition rollback %s while retirement joins cancellation", async (mode) => {
	const defect = new Error("acquisition rollback defect");
	const critical = new CriticalGameLifecycleError({
		operation: "engine-ownership",
		cause: new Error("existing critical failure"),
	});
	const adoption = Deferred.makeUnsafe<void>();
	const discarding = Deferred.makeUnsafe<void>();
	const finish = Deferred.makeUnsafe<void>();
	const discard = vi.fn();
	const hostReleased = vi.fn();
	const hostScope = Scope.makeUnsafe();
	const leaseScope = Scope.makeUnsafe();
	await Effect.runPromise(Scope.addFinalizerExit(hostScope, () => Effect.sync(hostReleased)));
	const resource = makeResource({
		packageId: "rollback",
		disposeWithoutSaveFx: Effect.sync(discard).pipe(
			Effect.andThen(Deferred.succeed(discarding, undefined)),
			Effect.andThen(Deferred.await(finish)),
			Effect.andThen(mode === "defect" ? Effect.die(defect) : Effect.fail(critical)),
		),
	});
	const service = await Effect.runPromise(
		createGameEngineResourceServiceFx({
			createResourceFx: (packageId, recordCleanupExitFx) =>
				acquireGameEngineResourceFx({
					packageId,
					recordCleanupExitFx,
					createGameFx: () => Effect.succeed(resource.game),
					rememberPackageFx: () =>
						Deferred.succeed(adoption, undefined).pipe(Effect.andThen(Effect.never)),
				}),
			clearSaveFx: () => Effect.void,
		}).pipe(Effect.provideService(Scope.Scope, hostScope)),
	);
	const acquisition = Effect.runPromiseExit(
		service
			.acquireLeaseFx({
				packageId: "rollback",
			})
			.pipe(Effect.provideService(Scope.Scope, leaseScope)),
	);
	await Effect.runPromise(Deferred.await(adoption));
	const cancelled = Effect.runPromiseExit(Scope.close(leaseScope, Exit.void));
	await Effect.runPromise(Deferred.await(discarding));
	const retiring = Effect.runPromiseExit(service.retireFx);
	Effect.runSync(Deferred.succeed(finish, undefined));
	await acquisition;
	await cancelled;
	const retired = await retiring;
	const current = await Effect.runPromiseExit(service.currentFx);
	const closed = await Effect.runPromiseExit(Scope.close(hostScope, Exit.void));

	for (const exit of [
		retired,
		closed,
	]) {
		expect(Exit.isFailure(exit)).toBe(true);
		if (Exit.isFailure(exit))
			expect(Cause.squash(exit.cause)).toBe(mode === "defect" ? defect : critical);
	}
	if (mode === "critical-rejection" && Exit.isFailure(retired))
		expect(Cause.hasFails(retired.cause)).toBe(true);
	expect(Exit.isFailure(current)).toBe(true);
	if (Exit.isFailure(current))
		expect(Cause.squash(current.cause)).toBeInstanceOf(CriticalGameLifecycleError);
	expect(discard).toHaveBeenCalledOnce();
	expect(hostReleased).toHaveBeenCalledOnce();
});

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
