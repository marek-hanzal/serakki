// @vitest-environment jsdom

import { Effect } from "effect";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";

import { ElectronRendererLayer } from "~/application-runtime/layer/ElectronRendererLayer";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { createFixture } from "./EditorSourcePublication.test/fixture";

beforeAll(() => {
	Effect.runSync(RendererRuntime.installFx(ElectronRendererLayer));
	RendererRuntime.runSync(Effect.void);
});
afterAll(() => RendererRuntime.dispose());

let fixture: Awaited<ReturnType<typeof createFixture>> | undefined;
afterEach(async () => {
	await fixture?.closeFn();
	fixture = undefined;
	vi.restoreAllMocks();
});

it("keeps saved Build metadata through a stale source read, cached loader remount, and the next Build", async () => {
	fixture = await createFixture("build-source-publication");
	const current = fixture;
	await current.startDelayedInvalidationFn();
	await current.buildFn(2);
	expect(await current.readDiskVersionFn()).toEqual({
		major: 2,
		minor: 0,
	});
	expect(current.container.textContent).toBe(`${current.project.revision}:2`);
	await current.finishReadFn();
	await vi.waitFor(() => {
		expect(current.readProjectFn).toHaveBeenCalledTimes(2);
		expect(current.container.textContent).toBe(`${current.project.revision}:2`);
	});
	expect(await current.readDiskVersionFn()).toEqual({
		major: 2,
		minor: 0,
	});
	await current.mountFn();
	expect(current.readControllerFn().version.major).toBe(2);
	await current.buildFn();
	expect(await current.readDiskVersionFn()).toEqual({
		major: 2,
		minor: 0,
	});
	expect(current.readControllerFn().buildFailure?.type).toBe("operational");
});

it("retires the old provider's source read without republishing it or logging an expected abort", async () => {
	fixture = await createFixture("retired-source-publication");
	const current = fixture;
	const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
	await current.buildFn(2);
	const accepted = current.readControllerFn().project;
	await current.startDelayedInvalidationFn();
	await current.mountFn();
	await current.finishReadFn();
	expect(current.readControllerFn().project).toBe(accepted);
	expect(current.readProjectFn).toHaveBeenCalledOnce();
	expect(consoleError).not.toHaveBeenCalled();
});
