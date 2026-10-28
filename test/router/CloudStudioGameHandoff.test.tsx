// @vitest-environment jsdom
import { Cause, Deferred, Effect, Exit } from "effect";
import { act } from "react";
import { expect, it, vi } from "vitest";
import type { RootContext } from "~/application-shell/context/RootContext";
import {
	createHarness,
	makeResource,
} from "~test/installed-game/service/GameEngineResourceFx.test/fixture";
import { mountGameRouteFn } from "~test/cloud-game/ui/useHostedGameController.lifecycle.test/fixture";

const edge = vi.hoisted(() => ({
	runPromiseExitFn: vi.fn(),
}));
vi.mock("~/application-runtime/service/RendererRuntime", () => ({
	RendererRuntime: {
		runSync: Effect.runSync,
		runPromise: async (fx: Effect.Effect<unknown, unknown>, options?: Effect.RunOptions) => {
			const exit: Exit.Exit<unknown, unknown> = await edge.runPromiseExitFn(fx, options);
			if (Exit.isFailure(exit)) throw exit.cause;
			return exit.value;
		},
		runPromiseExit: edge.runPromiseExitFn,
	},
}));
vi.mock("~/game-onboarding/fx/prepareGameEntryFx", () => ({
	prepareGameEntryFx: () => Effect.succeed(null),
}));
vi.mock("~/entitlement/fx/readHttpEntitlementsFx", () => ({
	readHttpEntitlementsFx: () =>
		Effect.succeed([
			{
				feature: "studio",
			},
		]),
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const prepareStudioFn = (route: Awaited<ReturnType<typeof mountGameRouteFn>>) => {
	route.router.routesById["/my"].options.beforeLoad = async ({ context }) => ({
		cloudAuth: {
			user: {
				id: "handoff-account",
				email: "handoff@example.test",
			},
			fetchFn: fetch,
			isRevokedFn: () => false,
			signOutFx: Effect.void,
		},
		rendererRuntime: context.rendererRuntime satisfies RootContext["rendererRuntime"],
		cloudPreferencesFx: Effect.void,
	});
	route.router.routesById["/my/studio"].update({
		component: () => <div data-ui="HandoffStudio" />,
	});
	const home = route.router.routesById["/my/studio/home"];
	home.options.beforeLoad = undefined;
	home.options.loader = undefined;
	home.update({
		component: () => null,
	});
};

it("keeps Game painted until its exact final save settles, including Active ownership ahead of producer cleanup", async () => {
	const saveGate = Deferred.makeUnsafe<void>();
	const producerGate = Deferred.makeUnsafe<void>();
	const producerRetiringFn = vi.fn();
	const producerStartedFn = vi.fn();
	const saveFn = vi.fn();
	const resource = makeResource({
		packageId: "A",
		disposeFx: Effect.sync(saveFn).pipe(Effect.andThen(Deferred.await(saveGate))),
	});
	const harness = createHarness(() => Effect.succeed(resource));
	edge.runPromiseExitFn.mockImplementation(harness.runtime.runPromiseExit);
	const route = await mountGameRouteFn();
	prepareStudioFn(route);
	try {
		await route.router.preloadRoute({
			to: "/my/studio/home",
		});
		expect(await harness.current()).toBe(resource);
		expect(saveFn).not.toHaveBeenCalled();
		const lease = route.router.state.matches.find(
			(match) => match.routeId === "/my/game/$packageId",
		)?.loaderData;
		if (lease === undefined) throw new Error("Missing Game route lease.");
		const producer = harness.runtime.runPromiseExit(
			lease.value.session.runFx(
				Effect.acquireUseRelease(
					Effect.sync(producerStartedFn),
					() => Effect.never,
					() =>
						Effect.sync(producerRetiringFn).pipe(
							Effect.andThen(Deferred.await(producerGate)),
						),
				),
			),
		);
		await vi.waitFor(() => expect(producerStartedFn).toHaveBeenCalledOnce());
		let navigation: Promise<void> | undefined;
		await act(async () => {
			navigation = route.router.navigate({
				to: "/my/studio/home",
			});
		});
		await vi.waitFor(() => expect(producerRetiringFn).toHaveBeenCalledOnce());
		await vi.waitFor(() => expect(saveFn).toHaveBeenCalledOnce());
		expect(route.router.state.status).toBe("pending");
		expect(route.host.querySelector('[data-ui="LifecycleGame"]')).not.toBeNull();
		expect(route.host.querySelector('[data-ui="HandoffStudio"]')).toBeNull();
		await act(async () => {
			Effect.runSync(Deferred.succeed(producerGate, undefined));
			Effect.runSync(Deferred.succeed(saveGate, undefined));
			await navigation;
			await producer;
		});
		expect(route.host.querySelector('[data-ui="HandoffStudio"]')).not.toBeNull();
		expect(await harness.current()).toBeNull();
		expect(saveFn).toHaveBeenCalledOnce();
	} finally {
		Effect.runSync(Deferred.succeed(producerGate, undefined));
		Effect.runSync(Deferred.succeed(saveGate, undefined));
		await route.unmountFn();
	}
});

it("refuses Studio with the exact canonical terminal error and complete save Cause", async () => {
	const gate = Deferred.makeUnsafe<void>();
	const rejection = new Error("Save rejected");
	const defect = new Error("Save defect");
	const cause = Cause.combine(Cause.fail(rejection), Cause.die(defect));
	const saveFn = vi.fn();
	const resource = makeResource({
		packageId: "A",
		disposeFx: Effect.sync(saveFn).pipe(
			Effect.andThen(Deferred.await(gate)),
			Effect.andThen(Effect.failCause(cause)),
		),
	});
	const harness = createHarness(() => Effect.succeed(resource));
	edge.runPromiseExitFn.mockImplementation(harness.runtime.runPromiseExit);
	vi.spyOn(console, "error").mockImplementation(() => undefined);
	const route = await mountGameRouteFn();
	prepareStudioFn(route);
	try {
		let navigation: Promise<void> | undefined;
		await act(async () => {
			navigation = route.router.navigate({
				to: "/my/studio/home",
			});
		});
		await vi.waitFor(() => expect(saveFn).toHaveBeenCalledOnce());
		expect(route.host.querySelector('[data-ui="HandoffStudio"]')).toBeNull();
		await act(async () => {
			Effect.runSync(Deferred.succeed(gate, undefined));
			await navigation;
		});
		const failure = resource.getCriticalFailureFn();
		const saveCause = failure?.cause;
		if (!Cause.isCause(saveCause)) throw new Error("Expected complete save Cause.");
		expect(saveCause.reasons.map((reason) => reason._tag)).toEqual([
			"Fail",
			"Die",
		]);
		expect(saveCause.reasons.filter(Cause.isFailReason)[0]?.error).toBe(rejection);
		expect(saveCause.reasons.filter(Cause.isDieReason)[0]?.defect).toBe(defect);
		expect(
			route.router.state.matches.find((match) => match.routeId === "/my/studio")?.error,
		).toBe(failure);
		expect(route.host.querySelector('[data-ui="HandoffStudio"]')).toBeNull();
		expect(route.host.querySelector('[data-ui="HostedGameFailure"]')).not.toBeNull();
		await expect(harness.prepareStudioHandoff()).rejects.toBe(failure);
		await expect(harness.current()).rejects.toBe(failure);
		expect(saveFn).toHaveBeenCalledOnce();
	} finally {
		Effect.runSync(Deferred.succeed(gate, undefined));
		await route.unmountFn();
	}
});

it("cancels only Studio's waiter on Back and readmits a fresh Game after the accepted save", async () => {
	const gate = Deferred.makeUnsafe<void>();
	const saveFn = vi.fn();
	const original = makeResource({
		packageId: "A",
		disposeFx: Effect.sync(saveFn).pipe(Effect.andThen(Deferred.await(gate))),
	});
	const reopened = makeResource({
		packageId: "A",
	});
	const createFn = vi
		.fn()
		.mockReturnValueOnce(Effect.succeed(original))
		.mockReturnValue(Effect.succeed(reopened));
	const harness = createHarness(createFn);
	edge.runPromiseExitFn.mockImplementation(harness.runtime.runPromiseExit);
	const route = await mountGameRouteFn();
	prepareStudioFn(route);
	try {
		let navigation: Promise<void> | undefined;
		await act(async () => {
			navigation = route.router.navigate({
				to: "/my/studio/home",
			});
		});
		await vi.waitFor(() => expect(saveFn).toHaveBeenCalledOnce());
		await act(async () => route.router.history.back());
		expect(await harness.current()).toBe(original);
		expect(route.host.querySelector('[data-ui="HandoffStudio"]')).toBeNull();
		expect(createFn).toHaveBeenCalledOnce();
		await act(async () => {
			Effect.runSync(Deferred.succeed(gate, undefined));
			await navigation;
		});
		await vi.waitFor(async () => {
			await act(async () => undefined);
			const state = route.readControllerFn("A").state;
			expect(state.kind).toBe("playing");
			if (state.kind === "playing") expect(state.resource).toBe(reopened);
			expect(await harness.current()).toBe(reopened);
		});
		expect(route.router.state.location.pathname).toBe("/my/game/A/board");
		expect(route.host.querySelector('[data-ui="HandoffStudio"]')).toBeNull();
		expect(saveFn).toHaveBeenCalledOnce();
		expect(createFn).toHaveBeenCalledTimes(2);
	} finally {
		Effect.runSync(Deferred.succeed(gate, undefined));
		await route.unmountFn();
	}
});
