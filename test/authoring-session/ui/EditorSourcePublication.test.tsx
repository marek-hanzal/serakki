// @vitest-environment jsdom

import { Effect } from "effect";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";

import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { createFixture } from "./EditorSourcePublication.test/fixture";

beforeAll(() => {
	Effect.runSync(RendererRuntime.installFx(TestRendererLayer));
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
		expect(current.readProjectFn).toHaveBeenCalledTimes(4);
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
