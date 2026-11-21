// @vitest-environment jsdom
import {
	boardRelease,
	enteredSlow,
	mountFn,
	project,
	releaseSlow,
} from "./StudioRouteSession.test/fixture";
import { Cause, Deferred, Effect, Exit, Scope, SubscriptionRef } from "effect";
import { act } from "react";
import { expect, it, vi } from "vitest";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { StudioBoardGameResource } from "~studio/studio-board/service/StudioBoardGameResource";
import { StudioTestUids as U } from "~test/project-authoring/support/studioTestPayload";

it("cancels a pending successor load and joins the active Board before retiring the mounted entry", async () => {
	const { router, scope } = await mountFn("/studio/independent%20project/items/list");
	await act(async () => {
		await router.load();
	});
	const owner = RendererRuntime.runSync(StudioBoardGameResource);
	await vi.waitFor(async () =>
		expect(await RendererRuntime.runPromise(SubscriptionRef.get(owner.state))).toMatchObject({
			type: "ready",
			resource: {
				game: {
					projectId: project.projectId,
				},
			},
		}),
	);
	let pending: Promise<void> | undefined;
	await act(async () => {
		pending = router.navigate({
			to: "/studio/$projectId/items/list",
			params: {
				projectId: "slow",
			},
		});
		await Effect.runPromise(Deferred.await(enteredSlow));
	});
	await act(async () => {
		await Effect.runPromise(Scope.close(scope, Exit.void));
	});
	await Effect.runPromise(Deferred.succeed(releaseSlow, undefined));
	await pending;
	expect(await RendererRuntime.runPromise(SubscriptionRef.get(owner.state))).toMatchObject({
		type: "idle",
	});
	await expect(
		router.options.context.rendererRuntime.runPromise(
			Effect.uninterruptible(owner.syncFx(project)),
		),
	).rejects.toThrow("closed");
	expect(await RendererRuntime.runPromise(SubscriptionRef.get(owner.state))).toMatchObject({
		type: "idle",
	});
});

it("retains the entire Board release Cause at the mounted Studio Scope boundary", async () => {
	const { router, scope } = await mountFn("/studio/independent%20project/items/list");
	await act(async () => {
		await router.load();
	});
	const owner = RendererRuntime.runSync(StudioBoardGameResource);
	const cause = Cause.combine(
		Cause.fail(new Error("Route disposal rejected")),
		Cause.die(new Error("Route disposal defect")),
	);
	boardRelease.cause = cause;
	try {
		const exit = await act(async () => Effect.runPromiseExit(Scope.close(scope, Exit.void)));
		if (Exit.isSuccess(exit)) throw new Error("Expected route finalizer defect.");
		const payload = exit.cause.reasons.find(Cause.isDieReason)?.defect;
		if (!Cause.isCause(payload)) throw new Error("Expected entire Cause as defect payload.");
		expect(payload.reasons.map((reason) => reason._tag)).toEqual(
			cause.reasons.map((reason) => reason._tag),
		);
		expect(payload.reasons.find(Cause.isFailReason)?.error).toBe(
			cause.reasons.find(Cause.isFailReason)?.error,
		);
		expect(payload.reasons.find(Cause.isDieReason)?.defect).toBe(
			cause.reasons.find(Cause.isDieReason)?.defect,
		);
	} finally {
		delete boardRelease.cause;
		await RendererRuntime.runPromise(owner.releaseCurrentFx);
	}
});

it("settles an already admitted React render acknowledgement when its Studio view is retired", async () => {
	const { router, scope } = await mountFn(
		`/studio/independent%20project/items/${U.water}/form/identity`,
	);
	await act(async () => {
		await router.load();
	});
	let acknowledgementResult: boolean | undefined;
	await act(async () => {
		const acknowledgement = router.startTransition(
			() => undefined,
			router.stores.matches.get(),
		);
		void acknowledgement.then((rendered) => {
			acknowledgementResult = rendered;
		});
		expect(acknowledgementResult).toBeUndefined();
		await Effect.runPromise(Scope.close(scope, Exit.void));
	});
	expect(acknowledgementResult).toBe(false);
});
