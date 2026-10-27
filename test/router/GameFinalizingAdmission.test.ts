// @vitest-environment jsdom
import { Deferred, Effect } from "effect";
import { Outlet } from "@tanstack/react-router";
import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as Atom from "effect/reactivity/Atom";

import { defaultSoundSettings } from "~/application-settings/constant/defaultSoundSettings";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { LauncherStartupConfigAtom } from "~/launcher/atom/LauncherStartupConfigAtom";
import type { LauncherStartup } from "~/launcher/type/LauncherStartup";
import { adoptTestGameEngineResourceFx } from "~test/support/createTestRendererRuntime";
import {
	createGame,
	createGameFxMock,
	createHarness,
	packageId,
	setUpGameLoadRouteTest,
	tearDownGameLoadRouteTest,
	renderRouter,
} from "~test/router/GameLoadRouteLifecycle.test/fixture";

beforeEach(() => {
	setUpGameLoadRouteTest();
	vi.useRealTimers();
});
afterEach(tearDownGameLoadRouteTest);

const startFinalizingAction = async (
	action: "reset" | "load" | "leave",
	disposalResultFx: Effect.Effect<void, unknown> = Effect.void,
) => {
	const started = Effect.runSync(Deferred.make<void>());
	const gate = Effect.runSync(Deferred.make<void>());
	const disposal = vi.fn();
	const disposeFx = Deferred.succeed(started, undefined).pipe(
		Effect.andThen(Deferred.await(gate)),
		Effect.andThen(Effect.sync(disposal)),
		Effect.andThen(disposalResultFx),
	);
	createGameFxMock.mockImplementation((createdPackageId) =>
		Effect.succeed(
			createGame({
				createdPackageId,
			}),
		),
	);
	createGameFxMock.mockReturnValueOnce(
		Effect.succeed({
			...createGame(),
			disposeFx,
			disposeWithoutSaveFx: disposeFx,
		}),
	);
	const harness = createHarness(`/desktop/game/${packageId}/board`);
	const resource = await harness.rendererRuntime.runPromise(
		adoptTestGameEngineResourceFx(packageId),
	);
	await harness.router.load();
	const navigateAction = () => {
		if (action === "reset")
			return harness.router.navigate({
				to: "/desktop/game/$packageId/action/reset",
				params: {
					packageId,
				},
			});
		if (action === "load")
			return harness.router.navigate({
				to: "/desktop/game/$packageId/action/load",
				params: {
					packageId,
				},
				search: {
					slot: "manual",
				},
			});
		return harness.router.navigate({
			to: "/desktop/game/$packageId/action/leave",
			params: {
				packageId,
			},
			search: {
				destination: "main-menu",
			},
		});
	};
	const current = () =>
		harness.rendererRuntime.runSync(
			GameEngineResourceFx.pipe(Effect.flatMap((service) => service.currentFx)),
		);
	return {
		...harness,
		resource,
		disposal,
		current,
		navigateAction,
		watchAdmission: (
			routeId:
				| "/desktop/game/$packageId"
				| "/desktop/enter-game/$packageId"
				| "/desktop/action/load-game/$packageId"
				| "/desktop/_launcher",
		) => {
			const admission = vi.spyOn(harness.router.routesById[routeId].options, "beforeLoad");
			admission.mockClear();
			return () => vi.waitFor(() => expect(admission).toHaveBeenCalledOnce());
		},
		started: Effect.runPromise(Deferred.await(started)),
		unblock: () => Effect.runSync(Deferred.succeed(gate, undefined)),
	};
};

it.each([
	"reset",
	"load",
	"leave",
] as const)(
	"waits for accepted %s before superseding to the same package's Board",
	async (action) => {
		const f = await startFinalizingAction(action);
		const accepted = f.navigateAction();
		await f.started;
		const admitting = f.watchAdmission("/desktop/game/$packageId");
		let admitted = false;
		const returning = f.router
			.navigate({
				to: "/desktop/game/$packageId/board",
				params: {
					packageId,
				},
			})
			.then(() => {
				admitted = true;
			});
		try {
			await admitting();
			expect(admitted).toBe(false);
			expect(f.current()).toBe(f.resource);
			expect(f.resource.game.presentation.isRetiredFn()).toBe(true);
		} finally {
			f.unblock();
		}
		await Promise.all([
			accepted,
			returning,
		]);
		expect(f.router.state.location.pathname).toBe(`/desktop/enter-game/${packageId}`);
		expect(f.router.state.matches.some((m) => m.routeId === "/desktop/game/$packageId")).toBe(
			false,
		);
		expect(f.current()).toBeNull();
		expect(f.disposal).toHaveBeenCalledOnce();
		expect(f.resource.getCriticalFailureFn()).toBeNull();
	},
);

it("preserves Main Menu when it supersedes accepted reset finalization", async () => {
	const f = await startFinalizingAction("reset");
	f.rendererRuntime.runSync(
		Atom.set(LauncherStartupConfigAtom, {
			heroUrl: "/hero.png",
			bootstrapFx: Effect.succeed({
				accent: "rose",
				defaultPackageId: null,
				cheatsAvailable: false,
				sound: defaultSoundSettings,
			} satisfies LauncherStartup.Result),
		}),
	);
	const accepted = f.navigateAction();
	await f.started;
	const admitting = f.watchAdmission("/desktop/_launcher");
	const returning = f.router.navigate({
		to: "/desktop/main-menu",
	});
	try {
		await admitting();
		expect(f.current()).toBe(f.resource);
		expect(f.disposal).not.toHaveBeenCalled();
	} finally {
		f.unblock();
	}
	await Promise.all([
		accepted,
		returning,
	]);
	expect(f.router.state.location.pathname).toBe("/desktop/main-menu");
	expect(f.router.state.matches.some((m) => m.status === "error")).toBe(false);
	expect(f.current()).toBeNull();
	expect(f.disposal).toHaveBeenCalledOnce();
	expect(f.resource.getCriticalFailureFn()).toBeNull();
	expect(createGameFxMock).toHaveBeenCalledOnce();
});

it("re-admits the same package after actual history Back supersedes reset", async () => {
	const f = await startFinalizingAction("reset");
	f.router.routesById["/desktop/game/$packageId/_scene"].update({
		component: Outlet,
	});
	f.router.routesById["/desktop/game/$packageId/_scene/board"].update({
		component: () => null,
	});
	await renderRouter(f.router);
	let accepted: Promise<void> | undefined;
	await act(async () => {
		accepted = f.navigateAction();
	});
	await f.started;
	const admitting = f.watchAdmission("/desktop/game/$packageId");
	await act(async () => f.router.history.back());
	try {
		await admitting();
		expect(f.current()).toBe(f.resource);
	} finally {
		await act(async () => {
			f.unblock();
			await accepted;
		});
	}
	await vi.waitFor(() => expect(f.router.state.status).toBe("idle"));
	expect(f.router.state.location.pathname).toBe(`/desktop/enter-game/${packageId}`);
	expect(f.current()).toBeNull();
	expect(f.disposal).toHaveBeenCalledOnce();
});

it.each([
	"reset",
	"load",
] as const)(
	"joins accepted %s before deciding whether a different package needs Leave",
	async (action) => {
		const f = await startFinalizingAction(action);
		const accepted = f.navigateAction();
		await f.started;
		const admitting = f.watchAdmission("/desktop/enter-game/$packageId");
		const entering = f.router.navigate({
			to: "/desktop/enter-game/$packageId",
			params: {
				packageId: "next-package",
			},
		});
		try {
			await admitting();
			expect(f.current()).toBe(f.resource);
		} finally {
			f.unblock();
		}
		await Promise.all([
			accepted,
			entering,
		]);
		expect(f.router.state.location.pathname).toBe("/desktop/enter-game/next-package");
		expect(f.router.state.matches.some((m) => m.status === "error")).toBe(false);
		expect(f.current()).toBeNull();
		expect(f.resource.getCriticalFailureFn()).toBeNull();
		expect(createGameFxMock).toHaveBeenCalledOnce();
		expect(f.disposal).toHaveBeenCalledOnce();
	},
);

it("publishes a fresh exact Game when direct package load supersedes finalization", async () => {
	const f = await startFinalizingAction("load");
	const accepted = f.navigateAction();
	await f.started;
	const admitting = f.watchAdmission("/desktop/action/load-game/$packageId");
	const entering = f.router.navigate({
		to: "/desktop/action/load-game/$packageId",
		params: {
			packageId: "next-package",
		},
	});
	try {
		await admitting();
		expect(f.current()).toBe(f.resource);
	} finally {
		f.unblock();
	}
	await Promise.all([
		accepted,
		entering,
	]);
	const current = f.current();
	expect(current).not.toBeNull();
	expect(current).not.toBe(f.resource);
	expect(current?.game.directory.packageId).toBe("next-package");
	expect(current?.game.presentation.isRetiredFn()).toBe(false);
	expect(
		f.router.state.matches.find((m) => m.routeId === "/desktop/game/$packageId")?.context
			.gameEngineResource,
	).toBe(current);
	expect(f.router.state.location.pathname).toBe("/desktop/game/next-package/board");
	expect(f.disposal).toHaveBeenCalledOnce();
});

it("cancels only superseded admission while the accepted reset still settles", async () => {
	const f = await startFinalizingAction("reset");
	const accepted = f.navigateAction();
	await f.started;
	const admitting = f.watchAdmission("/desktop/enter-game/$packageId");
	const entering = f.router.navigate({
		to: "/desktop/enter-game/$packageId",
		params: {
			packageId: "next-package",
		},
	});
	try {
		await admitting();
		await f.router.navigate({
			to: "/desktop/settings",
		});
		expect(f.current()).toBe(f.resource);
		expect(f.disposal).not.toHaveBeenCalled();
		expect(f.router.state.location.pathname).toBe("/desktop/settings/game");
	} finally {
		f.unblock();
	}
	await Promise.all([
		accepted,
		entering,
	]);
	expect(f.current()).toBeNull();
	expect(f.disposal).toHaveBeenCalledOnce();
	expect(f.router.state.location.pathname).toBe("/desktop/settings/game");
});

it("preserves the exact finalization failure instead of acquiring the waiting destination", async () => {
	const cause = new Error("reset disposal failed");
	const f = await startFinalizingAction("reset", Effect.fail(cause));
	const accepted = f.navigateAction();
	await f.started;
	const admitting = f.watchAdmission("/desktop/enter-game/$packageId");
	const entering = f.router.navigate({
		to: "/desktop/enter-game/$packageId",
		params: {
			packageId: "next-package",
		},
	});
	try {
		await admitting();
	} finally {
		f.unblock();
	}
	await Promise.all([
		accepted,
		entering,
	]);
	const failure = f.resource.getCriticalFailureFn();
	expect(failure).toMatchObject({
		operation: "game-reset",
		cause,
	});
	expect(f.router.state.matches.find((m) => m.status === "error")?.error).toBe(failure);
	expect(createGameFxMock).toHaveBeenCalledOnce();
	expect(f.disposal).toHaveBeenCalledOnce();
});
