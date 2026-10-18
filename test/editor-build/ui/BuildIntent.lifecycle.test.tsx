// @vitest-environment jsdom

import { Deferred, Effect } from "effect";
import { act } from "react";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { BuildCommandAtoms } from "~/editor-build/atom/BuildCommandAtoms";
import { refreshEditorProjectFx } from "~/authoring-session/fx/refreshEditorProjectFx";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { createFixtureFn } from "./BuildPublication.test/fixture";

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

it.each([
	"departure",
	"Refresh",
	"project replacement",
] as const)(
	"retires retained Build admission after %s and a later return to the original project",
	async (retirement) => {
		fixture = await createFixtureFn(`build-retired-${retirement}`);
		const f = fixture;
		const oldBuildFn = f.readControllerFn().buildFn;
		if (retirement === "Refresh") {
			await act(async () =>
				RendererRuntime.runPromise(
					refreshEditorProjectFx({
						projectId: f.project.projectId,
						isNavigationPendingFn: () => false,
					}),
				),
			);
		} else if (retirement === "project replacement") {
			await f.renderFn(true, await f.createProjectFn("build-project-b"));
		} else await f.renderFn(false);
		await act(async () => {
			oldBuildFn();
			await vi.waitFor(() =>
				expect(
					RendererAtomRegistry.get(BuildCommandAtoms.build(f.project.projectId)).waiting,
				).toBe(false),
			);
		});
		expect(f.saveBuildVersionFn).not.toHaveBeenCalled();
		expect(f.buildProjectFn).not.toHaveBeenCalled();
		await f.renderFn();
		await act(async () => oldBuildFn());
		expect(f.saveBuildVersionFn).not.toHaveBeenCalled();
		await f.buildFn();
		expect(f.saveBuildVersionFn).toHaveBeenCalledTimes(1);
	},
);

it("does not let old project setters erase the successor's draft or revive after A to B to A", async () => {
	fixture = await createFixtureFn("draft-project-a");
	const f = fixture;
	const old = f.readControllerFn();
	await f.renderFn(true, await f.createProjectFn("draft-project-b"));
	await act(async () => {
		f.readControllerFn().setMajorFn(8);
		f.readControllerFn().setMinorFn(2);
		f.readControllerFn().setSuffixFn("candidate");
	});
	await act(async () => {
		old.setMajorFn(9);
		old.setMinorFn(7);
		old.setSuffixFn("stale");
	});
	expect(f.readControllerFn().version).toEqual({
		major: 8,
		minor: 2,
		suffix: "candidate",
	});
	await f.renderFn();
	await act(async () => old.setMinorFn(7));
	expect(f.readControllerFn().version).toEqual(f.project.version);
	await act(async () => {
		f.readControllerFn().setMajorFn(3);
		f.readControllerFn().setMinorFn(4);
	});
	expect(f.readControllerFn().version).toEqual({
		major: 3,
		minor: 4,
	});
	expect(f.saveBuildVersionFn).not.toHaveBeenCalled();
});

it("retires a captured Build when a newer version draft supersedes its intent", async () => {
	fixture = await createFixtureFn("superseded-build-intent");
	const f = fixture;
	const oldBuildFn = f.readControllerFn().buildFn;
	await act(async () => {
		f.readControllerFn().setMajorFn(3);
		f.readControllerFn().setMinorFn(4);
		f.readControllerFn().setSuffixFn("candidate");
	});
	await act(async () => {
		oldBuildFn();
		await vi.waitFor(() =>
			expect(
				RendererAtomRegistry.get(BuildCommandAtoms.build(f.project.projectId)).waiting,
			).toBe(false),
		);
	});
	expect(f.saveBuildVersionFn).not.toHaveBeenCalled();
	expect(f.readControllerFn().version).toEqual({
		major: 3,
		minor: 4,
		suffix: "candidate",
	});
	await f.buildFn();
	expect(f.readControllerFn().artifact?.version).toBe("3.4-candidate");
});

it("rejects a pristine version setter captured before canonical metadata publication", async () => {
	fixture = await createFixtureFn("published-version-callback");
	const f = fixture;
	const old = f.readControllerFn();
	await f.publishVersionFn({
		major: 2,
		minor: 3,
	});
	await act(async () => old.setMinorFn(7));
	expect(f.readControllerFn().version).toEqual({
		major: 2,
		minor: 3,
	});
	await act(async () => f.readControllerFn().setMinorFn(7));
	expect(f.readControllerFn().version).toEqual({
		major: 2,
		minor: 7,
	});
});

it("rejects a retained Build callback while its already admitted intent is pending", async () => {
	fixture = await createFixtureFn("pending-build-callback");
	const f = fixture;
	const release = Deferred.makeUnsafe<void>();
	f.saveBuildVersionFn.mockImplementation(async (request) => {
		await Effect.runPromise(Deferred.await(release));
		return f.saveVersionFn(request);
	});
	const buildFn = f.readControllerFn().buildFn;
	try {
		await act(async () => {
			buildFn();
			await vi.waitFor(() => expect(f.saveBuildVersionFn).toHaveBeenCalledTimes(1));
		});
		await act(async () => buildFn());
		expect(f.saveBuildVersionFn).toHaveBeenCalledTimes(1);
		expect(f.readControllerFn().buildPending).toBe(true);
	} finally {
		await act(async () => {
			Effect.runSync(Deferred.succeed(release, undefined));
			await vi.waitFor(() => expect(f.readControllerFn().buildPending).toBe(false));
		});
	}
	expect(f.saveBuildVersionFn).toHaveBeenCalledTimes(1);
	expect(f.buildProjectFn).toHaveBeenCalledTimes(1);
});
