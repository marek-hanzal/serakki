// @vitest-environment jsdom

import { Cause, Deferred, Effect, Exit } from "effect";
import { act } from "react";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import * as AsyncResult from "effect/reactivity/AsyncResult";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { createFixtureFn } from "./BuildPublication.test/fixture";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { BuildCommandAtoms } from "~/studio-build/atom/BuildCommandAtoms";
import { refreshStudioProjectFx } from "~/authoring-session/fx/refreshStudioProjectFx";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
beforeAll(() => {
	Effect.runSync(RendererRuntime.installFx(TestRendererLayer));
	RendererRuntime.runSync(Effect.void);
});
afterAll(() => RendererRuntime.dispose());
let fixture: Awaited<ReturnType<typeof createFixtureFn>> | undefined;
afterEach(async () => {
	await fixture?.closeFn();
	fixture = undefined;
});

it("reads pristine output settings from canonical publication so the next Build cannot replay an old version", async () => {
	fixture = await createFixtureFn("pristine-build-version");
	const f = fixture;
	const version = {
		major: 2,
		minor: 3,
		suffix: "candidate",
	};
	await f.publishVersionFn(version);
	expect(f.readControllerFn().version).toEqual(version);
	await f.buildFn();
	expect(f.saveBuildVersionFn).toHaveBeenCalledExactlyOnceWith({
		projectId: f.project.projectId,
		version,
	});
	expect(f.readControllerFn().artifact?.version).toBe("2.3-candidate");
});

it("retains an authored version through publication and releases it when the user undoes the draft", async () => {
	fixture = await createFixtureFn("dirty-build-version");
	const f = fixture;
	await act(async () => f.readControllerFn().setMajorFn(3));
	await f.publishVersionFn({
		major: 2,
		minor: 3,
	});
	expect(f.readControllerFn().version).toEqual({
		...f.project.version,
		major: 3,
	});
	await act(async () => f.readControllerFn().setMajorFn(f.project.version.major));
	expect(f.readControllerFn().version).toEqual({
		major: 2,
		minor: 3,
	});
});

it("retires an acknowledged draft and hides the old artifact after saved metadata changes without a revision", async () => {
	fixture = await createFixtureFn("acknowledged-build-version");
	const f = fixture;
	await act(async () => f.readControllerFn().setMajorFn(3));
	await f.buildFn();
	expect(f.readControllerFn().artifact?.version).toBe("3.0");
	const revision = f.readControllerFn().project.revision;
	await f.publishVersionFn({
		major: 4,
		minor: 0,
	});
	expect(f.readControllerFn().project.revision).toBe(revision);
	expect(f.readControllerFn().version).toEqual({
		major: 4,
		minor: 0,
	});
	expect(f.readControllerFn().artifact).toBeUndefined();
	expect(f.readControllerFn().buildStatus).toBe("stale");
	expect(f.readControllerFn().installAvailable).toBe(false);
});

it("rereads canonical settings after an older accepted version response settles", async () => {
	fixture = await createFixtureFn("late-build-version");
	const f = fixture;
	const gate = Effect.runSync(Deferred.make<void>());
	f.saveBuildVersionFn.mockImplementationOnce(async (request) => {
		const accepted = await f.saveVersionFn(request);
		await Effect.runPromise(Deferred.await(gate));
		return accepted;
	});
	try {
		await act(async () => {
			f.readControllerFn().setMajorFn(3);
			f.readControllerFn().setMinorFn(2);
		});
		expect(f.readControllerFn().version).toEqual({
			major: 3,
			minor: 2,
		});
		await act(async () => {
			f.readControllerFn().buildFn();
			await vi.waitFor(() => expect(f.saveBuildVersionFn).toHaveBeenCalledOnce());
		});
		await f.publishVersionFn({
			major: 4,
			minor: 0,
		});
		await act(async () => {
			await Effect.runPromise(Deferred.succeed(gate, undefined));
			await vi.waitFor(() =>
				expect(
					AsyncResult.isSuccess(
						RendererAtomRegistry.get(BuildCommandAtoms.build(f.project.projectId)),
					),
				).toBe(true),
			);
		});
		expect(f.readControllerFn().project.version).toEqual({
			major: 4,
			minor: 0,
		});
		expect(f.readControllerFn().version).toEqual({
			major: 3,
			minor: 2,
		});
		expect(f.readControllerFn().artifact?.version).toBe("4.0");
	} finally {
		Effect.runSync(Deferred.succeed(gate, undefined));
	}
});

it("drains the complete accepted Build before Refresh, even after its routed consumer leaves", async () => {
	fixture = await createFixtureFn("build-refresh-admission");
	const f = fixture;
	const saveGate = Effect.runSync(Deferred.make<void>());
	const buildGate = Effect.runSync(Deferred.make<void>());
	const buildFn = f.buildProjectFn.getMockImplementation();
	if (buildFn === undefined) throw new Error("Missing synthetic Build transport");
	f.saveBuildVersionFn.mockImplementationOnce(async (request) => {
		const accepted = await f.saveVersionFn(request);
		await Effect.runPromise(Deferred.await(saveGate));
		return accepted;
	});
	f.buildProjectFn.mockImplementationOnce(async (request) => {
		const artifact = await buildFn(request);
		await Effect.runPromise(Deferred.await(buildGate));
		return artifact;
	});
	const admission = RendererRuntime.runSync(ProjectWriteAdmission);
	let refreshing: Promise<Exit.Exit<unknown, unknown>> | undefined;
	try {
		await act(async () => f.readControllerFn().setMajorFn(5));
		await act(async () => {
			f.readControllerFn().buildFn();
			await vi.waitFor(() => expect(f.saveBuildVersionFn).toHaveBeenCalledOnce());
		});
		const refresh = RendererRuntime.runPromiseExit(
			refreshStudioProjectFx({
				projectId: f.project.projectId,
				isNavigationPendingFn: () => false,
			}),
		);
		refreshing = refresh;
		await vi.waitFor(() => expect(admission.isNavigationBlockedFn()).toBe(true));
		expect(f.refreshProjectFn).not.toHaveBeenCalled();
		await f.renderFn(false);
		await act(async () => {
			await Effect.runPromise(Deferred.succeed(saveGate, undefined));
			await vi.waitFor(() => expect(f.buildProjectFn).toHaveBeenCalledOnce());
		});
		expect(f.refreshProjectFn).not.toHaveBeenCalled();
		await act(async () => {
			await Effect.runPromise(Deferred.succeed(buildGate, undefined));
			const exit = await refresh;
			if (Exit.isFailure(exit)) throw Cause.squash(exit.cause);
		});
		expect(f.refreshProjectFn).toHaveBeenCalledOnce();
		await f.renderFn();
		expect(f.readControllerFn().version.major).toBe(5);
		expect(f.readControllerFn().artifact).toBeUndefined();
		expect(f.readControllerFn().buildStatus).toBe("stale");
	} finally {
		Effect.runSync(Deferred.succeed(saveGate, undefined));
		Effect.runSync(Deferred.succeed(buildGate, undefined));
		await refreshing;
	}
});
