// @vitest-environment jsdom

import { Deferred, Effect, Exit, Scope } from "effect";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { bootstrapRendererControlledCloseFx } from "~/application-runtime/fx/bootstrapRendererControlledCloseFx";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { StudioUnsavedChanges } from "~/authoring-session/service/StudioUnsavedChanges";
import type { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import {
	createTestRendererRuntime,
	UnavailableStudioProjectRepository,
} from "~test/support/createTestRendererRuntime";
import { createLifecycle } from "./bootstrapRendererControlledCloseFx.test/fixture";

const cleanups: Array<() => Promise<void>> = [];

beforeEach(() => vi.useRealTimers());
afterEach(async () => {
	for (const cleanupFn of cleanups.splice(0)) await cleanupFn();
});

const createIdlePassFn = () => {
	const entered = Effect.runSync(Deferred.make<void>());
	const release = Effect.runSync(Deferred.make<void>());
	return {
		entered,
		release,
		effect: Deferred.succeed(entered, undefined).pipe(Effect.andThen(Deferred.await(release))),
	};
};

const createDraftCloseFn = ({
	awaitIdleFx,
	saveFn = () => Promise.resolve(),
}: {
	readonly awaitIdleFx: ProjectRepository.Service["awaitIdleFx"];
	readonly saveFn?: () => Promise<void>;
}) => {
	const { rendererRuntime } = createTestRendererRuntime({
		createResourceFx: () => Effect.never,
		studioProjectRepository: {
			...UnavailableStudioProjectRepository,
			awaitIdleFx,
		},
	});
	const owner = rendererRuntime.runSync(StudioUnsavedChanges);
	let dirty = false;
	const unregisterFn = owner.registerFn("template:close", {
		discardFn: () => {
			dirty = false;
		},
		isDirtyFn: () => dirty,
		isValidFn: () => true,
		ownsRouteFn: () => false,
		saveFn: async () => {
			await saveFn();
			dirty = false;
			return true;
		},
	});
	const closeScope = Effect.runSync(Scope.make());
	const lifecycle = createLifecycle();
	const navigateFn = vi.fn(() => Promise.resolve());
	rendererRuntime.runSync(
		bootstrapRendererControlledCloseFx({
			lifecycle: lifecycle.lifecycle,
			rendererRuntime,
			router: {
				state: {
					status: "idle",
					matches: [],
				},
				navigate: navigateFn,
			},
		}).pipe(Effect.provideService(Scope.Scope, closeScope)),
	);
	cleanups.push(async () => {
		unregisterFn();
		await Effect.runPromise(Scope.close(closeScope, Exit.void));
		await rendererRuntime.dispose();
	});
	return {
		closeFn: lifecycle.readBeforeClose(),
		claimNativeFn: () =>
			rendererRuntime.runPromise(
				Effect.scoped(
					Effect.flatMap(GameEngineResourceFx, (service) => service.claimNativeCloseFx),
				),
			),
		readyFn: lifecycle.readBeforeCloseReady(),
		editFn: () => {
			dirty = true;
			owner.refreshFn();
		},
		navigateFn,
		owner,
	};
};

it("lets a draft created during admitted native work cancel native close", async () => {
	const idle = createIdlePassFn();
	const close = createDraftCloseFn({
		awaitIdleFx: idle.effect,
	});
	let settled = false;
	const result = close.closeFn().then(
		() => {
			settled = true;
			return undefined;
		},
		(error: unknown) => {
			settled = true;
			return error;
		},
	);
	await Effect.runPromise(Deferred.await(idle.entered));
	close.editFn();
	Effect.runSync(Deferred.succeed(idle.release, undefined));
	await vi.waitFor(() => expect(close.owner.getSnapshotFn().promptOpen).toBe(true));
	expect(settled).toBe(false);
	await close.owner.decideFn("cancel");
	expect(await result).toEqual(
		expect.objectContaining({
			message: expect.stringContaining("unsaved changes"),
		}),
	);
	expect(close.owner.getSnapshotFn().hasDirtySession).toBe(true);
	expect(close.navigateFn).not.toHaveBeenCalled();
	await expect(close.claimNativeFn()).resolves.toBeNull();
});

it("joins native work after a late Save and checks drafts again before native acknowledgement", async () => {
	const firstIdle = createIdlePassFn();
	const afterSaveIdle = createIdlePassFn();
	const saved = Effect.runSync(Deferred.make<void>());
	const saveFn = vi.fn(() => Effect.runPromise(Deferred.await(saved)));
	let idlePass = 0;
	const close = createDraftCloseFn({
		awaitIdleFx: Effect.suspend(() => {
			idlePass += 1;
			if (idlePass === 1) return firstIdle.effect;
			if (idlePass === 2) return afterSaveIdle.effect;
			return Effect.void;
		}),
		saveFn,
	});
	let settled = false;
	const result = close.closeFn().then(() => {
		settled = true;
	});
	await Effect.runPromise(Deferred.await(firstIdle.entered));
	close.editFn();
	Effect.runSync(Deferred.succeed(firstIdle.release, undefined));
	await vi.waitFor(() => expect(close.owner.getSnapshotFn().promptOpen).toBe(true));
	const decision = close.owner.decideFn("save");
	expect(saveFn).toHaveBeenCalledOnce();
	expect(settled).toBe(false);
	expect(idlePass).toBe(1);
	Effect.runSync(Deferred.succeed(saved, undefined));
	await decision;
	await Effect.runPromise(Deferred.await(afterSaveIdle.entered));
	expect(settled).toBe(false);
	expect(close.owner.getSnapshotFn().hasDirtySession).toBe(false);
	close.editFn();
	Effect.runSync(Deferred.succeed(afterSaveIdle.release, undefined));
	await vi.waitFor(() => expect(close.owner.getSnapshotFn().promptOpen).toBe(true));
	expect(settled).toBe(false);
	await close.owner.decideFn("discard");
	await result;
	await close.readyFn();
	expect(idlePass).toBe(3);
	expect(close.owner.getSnapshotFn().hasDirtySession).toBe(false);
	expect(close.navigateFn).not.toHaveBeenCalled();
});
