// @vitest-environment jsdom

import { Cause, Deferred, Effect, Exit, SubscriptionRef } from "effect";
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
import { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import type { GameDiagnosticSchema } from "~/game-config-diagnostic/schema/GameDiagnosticSchema";
import type { saveStudioBuildFx } from "~/studio-build/fx/saveStudioBuildFx";

const saving = vi.hoisted(() => ({
	saveFx: vi.fn(),
}));
vi.mock("~/studio-build/fx/saveStudioBuildFx", () => ({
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

it("resets settled output and failure across remount, allowing identical builds to show their warnings again", async () => {
	fixture = await createFixtureFn("reset-build-result");
	const f = fixture;
	const buildFn = f.buildProjectFn.getMockImplementation();
	if (buildFn === undefined) throw new Error("Missing Build transport");
	const diagnostics: ReadonlyArray<GameDiagnosticSchema.Type> = [
		{
			code: "resource:unused",
			severity: "warning",
			path: [
				"resources",
				"unused",
			],
			resourceUid: "unused",
			message: "Unused asset",
		},
	];
	f.buildProjectFn.mockImplementation(async (request) => {
		const response = await buildFn(request);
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

it.each([
	"save",
	"install",
] as const)(
	"refuses Reset while a same-tick %s is admitted without interrupting it",
	async (operation) => {
		fixture = await createFixtureFn(`reset-during-${operation}`);
		const f = fixture;
		const release = Deferred.makeUnsafe<void>();
		const installRelease = Deferred.makeUnsafe<void>();
		const choice = Promise.withResolvers<FileSystemDirectoryHandle>();
		const directory = {
			name: "selected",
			// biome-ignore lint/nursery/noUnsafeTypeAssertion: Reset lifecycle tests pass only native handle identity to the mocked save operation; filesystem behavior has its own owning tests.
		} as FileSystemDirectoryHandle;
		const pickerFn = vi.fn(() => choice.promise);
		vi.stubGlobal("showDirectoryPicker", pickerFn);
		const catalog = RendererRuntime.runSync(GameDirectoryCatalog);
		const originalState = Effect.runSync(SubscriptionRef.get(catalog.state));
		saving.saveFx.mockReset().mockImplementation((request: saveStudioBuildFx.Props) =>
			Effect.sync(() =>
				request.onProgressFn({
					completed: 0,
					total: 3,
					file: "hero.avif",
				}),
			).pipe(
				Effect.andThen(Deferred.await(release)),
				Effect.as({
					directory: "saved",
					files: 3,
				}),
			),
		);
		const install = vi.spyOn(catalog, "installFx").mockImplementation((request) =>
			Deferred.await(installRelease).pipe(
				Effect.as({
					packageId: request.packageId,
					contentHash: request.contentHash,
					projectRevision: request.expectedRevision,
					title: "Build",
					version: "1.0",
					source: "user",
					serakki: SerakkiAppVersion,
				}),
			),
		);
		try {
			await act(async () =>
				Effect.runSync(
					SubscriptionRef.set(catalog.state, {
						type: "ready",
						games: [],
					}),
				),
			);
			await f.buildFn();
			await act(async () =>
				vi.waitFor(() => expect(f.readControllerFn().installAvailable).toBe(true)),
			);
			const controller = f.readControllerFn();
			const initial = RendererAtomRegistry.get(BuildCommandAtoms.build(f.project.projectId));
			await act(async () => {
				if (operation === "save") {
					controller.saveArtifactFn();
					controller.saveArtifactFn();
					controller.installArtifactFn();
					expect(pickerFn).toHaveBeenCalledOnce();
					expect(saving.saveFx).not.toHaveBeenCalled();
				} else controller.installArtifactFn();
				controller.resetFn();
				expect(RendererAtomRegistry.get(BuildCommandAtoms.build(f.project.projectId))).toBe(
					initial,
				);
			});
			if (operation === "save") {
				expect(f.readControllerFn().saveState.type).toBe("picking");
				await act(async () => choice.resolve(directory));
			}
			await vi.waitFor(() =>
				expect(operation === "save" ? saving.saveFx : install).toHaveBeenCalledOnce(),
			);
			expect(f.readControllerFn().artifact).toBeDefined();
			if (operation === "save") {
				expect(f.readControllerFn().saveState.type).toBe("running");
				await act(async () => f.readControllerFn().resetFn());
				expect(RendererAtomRegistry.get(BuildCommandAtoms.build(f.project.projectId))).toBe(
					initial,
				);
			}
			await act(async () => {
				Effect.runSync(
					Deferred.succeed(operation === "save" ? release : installRelease, undefined),
				);
				await vi.waitFor(() =>
					expect(
						operation === "save"
							? f.readControllerFn().savePending
							: f.readControllerFn().installPending,
					).toBe(false),
				);
			});
			if (operation === "save") {
				expect(f.readControllerFn().saveState.type).toBe("success");
				expect(f.readControllerFn().installPending).toBe(true);
				await act(async () => f.readControllerFn().closeSaveFn());
				expect(f.readControllerFn().saveState.type).toBe("success");
				expect(f.readControllerFn().artifact).toBeDefined();
				await act(async () => {
					Effect.runSync(Deferred.succeed(installRelease, undefined));
					await vi.waitFor(() => expect(f.readControllerFn().installPending).toBe(false));
				});
				await act(async () => f.readControllerFn().closeSaveFn());
			} else await act(async () => f.readControllerFn().resetFn());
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
			Effect.runSync(Deferred.succeed(installRelease, undefined));
			install.mockRestore();
			await act(async () =>
				Effect.runSync(SubscriptionRef.set(catalog.state, originalState)),
			);
		}
	},
);
