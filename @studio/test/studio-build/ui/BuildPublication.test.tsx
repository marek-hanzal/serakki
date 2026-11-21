// @vitest-environment jsdom
// long-file: 334 lines; one Build publication suite over the shared routed fixture and its hoisted artifact-save mock.
import { Cause, Deferred, Effect, Exit } from "effect";
import { act } from "react";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import * as AsyncResult from "effect/reactivity/AsyncResult";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { createFixtureFn } from "./BuildPublication.test/fixture";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { BuildCommandAtoms } from "~studio/studio-build/atom/BuildCommandAtoms";
import { refreshStudioProjectFx } from "~studio/authoring-session/fx/refreshStudioProjectFx";
import { ProjectWriteAdmission } from "~studio/project-authoring/service/ProjectWriteAdmission";
import type { GameDiagnosticSchema } from "~studio/game-config-diagnostic/schema/GameDiagnosticSchema";
import type { saveStudioBuildFx } from "~studio/studio-build/fx/saveStudioBuildFx";

const saving = vi.hoisted(() => ({
	saveFx: vi.fn(),
}));
vi.mock("~studio/studio-build/fx/saveStudioBuildFx", () => ({
	saveStudioBuildFx: saving.saveFx,
}));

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
	vi.unstubAllGlobals();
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

it("resets settled output and failure across remount, allowing identical builds to show their warnings again", async () => {
	fixture = await createFixtureFn("reset-build-result");
	const f = fixture;
	const buildFn = f.buildProjectFn.getMockImplementation();
	if (buildFn === undefined) throw new Error("Missing Build transport");
	const diagnostics: GameDiagnosticSchema.Type[] = [
		{
			code: "resource:unused",
			severity: "warning",
			path: [
				"resources",
				"9901",
			],
			resourceUid: 9901,
			message: "Unused asset",
		},
	];
	f.buildProjectFn.mockImplementation(async (request) => {
		const response = await buildFn(request);
		if (response.type === "failure") return response;
		return {
			...response,
			value: {
				...response.value,
				diagnostics,
			},
		};
	});
	await f.buildFn();
	const settled = f.readControllerFn();
	const version = settled.project.version;
	await act(async () => settled.dismissValidationFn());
	expect(f.readControllerFn().validationVisible).toBe(false);
	await act(async () => f.readControllerFn().resetFn());
	await act(async () => settled.dismissValidationFn());
	expect(
		AsyncResult.isInitial(
			RendererAtomRegistry.get(BuildCommandAtoms.build(f.project.projectId)),
		),
	).toBe(true);
	expect(f.readControllerFn()).toMatchObject({
		buildStatus: "not-built",
		diagnostics: [],
		artifact: undefined,
		buildFailure: undefined,
	});
	expect(
		(await Effect.runPromise(f.repository.readProjectFx(f.project.projectId)))?.version,
	).toEqual(version);
	await f.renderFn(false);
	await f.renderFn();
	expect(f.readControllerFn().artifact).toBeUndefined();
	await f.buildFn();
	expect(f.readControllerFn().diagnostics).toEqual(diagnostics);
	expect(f.readControllerFn().validationVisible).toBe(true);
	await act(async () => settled.resetFn());
	expect(f.readControllerFn().artifact).toBeDefined();
	f.buildProjectFn.mockRejectedValueOnce(new Error("Build storage failed"));
	await act(async () => {
		f.readControllerFn().buildFn();
		await vi.waitFor(() => expect(f.readControllerFn().buildFailure).toBeDefined());
	});
	await act(async () => f.readControllerFn().resetFn());
	expect(f.readControllerFn()).toMatchObject({
		buildStatus: "not-built",
		diagnostics: [],
		buildFailure: undefined,
	});
});

it("refuses Reset while a same-tick Save is admitted without interrupting it", async () => {
	fixture = await createFixtureFn("reset-during-save");
	const f = fixture;
	const release = Deferred.makeUnsafe<void>();
	const choice = Promise.withResolvers<FileSystemDirectoryHandle>();
	const selectedDirectory = {
		name: "selected",
	};
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: The mocked save operation only consumes the native handle identity.
	const directory = selectedDirectory as FileSystemDirectoryHandle;
	const pickerFn = vi.fn(() => choice.promise);
	vi.stubGlobal("showDirectoryPicker", pickerFn);
	saving.saveFx.mockReset().mockImplementation((request: saveStudioBuildFx.Props) =>
		Effect.sync(() =>
			request.onProgressFn({
				completed: 0,
				total: 3,
				file: "hero.avif",
			}),
		).pipe(Effect.andThen(Deferred.await(release))),
	);
	try {
		await f.buildFn();
		const controller = f.readControllerFn();
		const initial = RendererAtomRegistry.get(BuildCommandAtoms.build(f.project.projectId));
		await act(async () => {
			controller.saveArtifactFn();
			controller.saveArtifactFn();
			controller.resetFn();
		});
		expect(pickerFn).toHaveBeenCalledOnce();
		expect(saving.saveFx).not.toHaveBeenCalled();
		expect(RendererAtomRegistry.get(BuildCommandAtoms.build(f.project.projectId))).toBe(
			initial,
		);
		expect(f.readControllerFn().saveState.type).toBe("picking");
		await act(async () => choice.resolve(directory));
		await vi.waitFor(() => expect(saving.saveFx).toHaveBeenCalledOnce());
		expect(f.readControllerFn().saveState.type).toBe("running");
		await act(async () => f.readControllerFn().resetFn());
		expect(RendererAtomRegistry.get(BuildCommandAtoms.build(f.project.projectId))).toBe(
			initial,
		);
		await act(async () => {
			Effect.runSync(Deferred.succeed(release, undefined));
			await vi.waitFor(() => expect(f.readControllerFn().savePending).toBe(false));
		});
		expect(f.readControllerFn().saveState.type).toBe("success");
		await act(async () => f.readControllerFn().closeSaveFn());
		expect(f.readControllerFn()).toMatchObject({
			artifact: undefined,
			buildStatus: "not-built",
			diagnostics: [],
			saveState: {
				type: "idle",
			},
		});
		expect(f.readControllerFn().version).toEqual(controller.version);
	} finally {
		choice.resolve(directory);
		Effect.runSync(Deferred.succeed(release, undefined));
	}
});
