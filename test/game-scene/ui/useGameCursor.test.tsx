// @vitest-environment jsdom

import { Cause, Deferred, Effect, Exit, Option } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

import { useGameCursor } from "~/game-scene/ui/useGameCursor";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { createGameEngineResourceFx } from "~/playable-game/fx/createGameEngineResourceFx";
import {
	createHarness,
	makeResource,
} from "~test/installed-game/service/GameEngineResourceFx.test/fixture";
import { createTestGameSession } from "~test/support/createTestGameSession";

const ports = vi.hoisted(() => ({
	createFn: vi.fn(),
}));
vi.mock("~/game-scene/fx/createGameCursorFx", () => ({
	createGameCursorFx: ports.createFn,
}));
vi.mock("~/application-runtime/service/RendererRuntime", () => ({
	RendererRuntime: {
		runSync: Effect.runSync,
		runPromiseExit: Effect.runPromiseExit,
	},
}));

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("joins failed cursor cleanup after unmount and blocks installed successors while disposing the exact session once", async () => {
	const defect = new Error("Cursor close failed after shell unmount");
	const closing = Deferred.makeUnsafe<void>();
	const finish = Deferred.makeUnsafe<void>();
	const disposedFn = vi.fn();
	const cursorClosedFn = vi.fn();
	ports.createFn.mockReturnValue(
		Effect.succeed({
			closeFx: Effect.sync(cursorClosedFn).pipe(
				Effect.andThen(Deferred.succeed(closing, undefined)),
				Effect.andThen(Deferred.await(finish)),
				Effect.andThen(Effect.die(defect)),
			),
		}),
	);
	const seed = makeResource({
		packageId: "cursor-owner",
	});
	const session = await createTestGameSession({
		config: seed.game.config,
		startPaused: true,
		tickIntervalMs: 60_000,
	});
	const resource = Effect.runSync(
		createGameEngineResourceFx({
			...seed.game,
			...session,
			disposeFx: session.disposeFx.pipe(Effect.tap(() => Effect.sync(disposedFn))),
		}),
	);
	const reportFn = vi.spyOn(resource.game, "reportCriticalFailureFn");
	const successor = makeResource({
		packageId: "successor",
	});
	const harness = createHarness((packageId) =>
		Effect.succeed(packageId === "cursor-owner" ? resource : successor),
	);
	const owner = harness.startLease("cursor-owner");
	await harness.adopt(await owner.promise);
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	const Probe = () => <main ref={useGameCursor(resource.game)} />;
	let unmounted = false;
	try {
		await act(async () => root.render(<Probe />));
		await vi.waitFor(() => expect(ports.createFn).toHaveBeenCalledOnce());
		await act(async () => root.unmount());
		unmounted = true;
		await Effect.runPromise(Deferred.await(closing));
		const releasing = harness.runtime.runPromiseExit(
			GameEngineResourceFx.pipe(
				Effect.flatMap((service) =>
					service.releaseFx({
						resource,
					}),
				),
			),
		);
		await vi.waitFor(() => expect(resource.game.presentation.isRetiredFn()).toBe(true));
		Effect.runSync(Deferred.succeed(finish, undefined));
		await vi.waitFor(() => expect(reportFn).toHaveBeenCalledOnce());
		const cause: unknown = reportFn.mock.calls[0]?.[1];
		if (!Cause.isCause(cause)) throw new Error("Missing complete cursor cleanup Cause.");
		const reasons = [
			expect.objectContaining({
				_tag: "Interrupt",
			}),
			expect.objectContaining({
				_tag: "Die",
				defect,
			}),
		];
		expect(cause.reasons).toEqual(reasons);
		expect(resource.game.getFatalErrorFn()?.cause).toBe(cause);
		const retirement = await Effect.runPromiseExit(resource.game.presentation.retireFx);
		if (!Exit.isFailure(retirement)) throw new Error("Cursor retirement lost its failure.");
		expect(retirement.cause.reasons).toEqual(reasons);
		const release = await releasing;
		if (!Exit.isFailure(release)) throw new Error("Installed release lost cursor failure.");
		expect(Cause.findErrorOption(release.cause)).toEqual(
			Option.some(resource.getCriticalFailureFn()),
		);
		const next = harness.startLeaseExit("successor");
		expect(Exit.isFailure(await next.promise)).toBe(true);
		await next.close();
		expect(cursorClosedFn).toHaveBeenCalledOnce();
		expect(disposedFn).toHaveBeenCalledOnce();
	} finally {
		Effect.runSync(Deferred.succeed(finish, undefined));
		if (!unmounted) await act(async () => root.unmount());
		host.remove();
		await owner.close();
		await Effect.runPromise(session.disposeWithoutSaveFx);
	}
});
