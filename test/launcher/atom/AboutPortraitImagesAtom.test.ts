// @vitest-environment jsdom

import { scheduleTask } from "@effect/atom-react";
import { Effect } from "effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { AboutPortraitImagesAtom } from "~/launcher/atom/AboutPortraitImagesAtom";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";

const harness = vi.hoisted(
	(): {
		loadFailure: Error | undefined;
		startupFailure: Error | undefined;
		loadedPackageIds: string[];
	} => ({
		loadFailure: undefined,
		startupFailure: undefined,
		loadedPackageIds: [],
	}),
);

const payload = {
	config: GameConfigSchema.parse({
		resources: {
			hero: "hero",
			"avatar-01": "avatar:two",
			"avatar-03": "avatar:missing",
			"avatar-05": "avatar:one",
			"avatar-08": "avatar:eight",
		},
		meta: {
			runtime: "mini",
			id: "game:about-portraits",
			title: "About portraits",
			board: {
				width: 1,
				height: 1,
			},
		},
		start: {
			currentSpace: 0,
			spaces: [],
		},
		items: {},
	}),
	resources: [
		{
			uid: "hero",
			type: "image",
			url: "serakki://game/resource/hero",
		},
		{
			uid: "avatar:one",
			type: "image",
			url: "serakki://game/resource/avatar-one",
		},
		{
			uid: "avatar:two",
			type: "image",
			url: "serakki://game/resource/avatar-two",
		},
		{
			uid: "avatar:eight",
			type: "image",
			url: "serakki://game/resource/avatar-eight",
		},
	],
};

vi.mock("~/launcher/atom/LauncherStartupAtom", async () => {
	const Atom = await import("effect/reactivity/Atom");
	return {
		LauncherStartupAtom: Atom.make(
			Effect.suspend(() =>
				harness.startupFailure === undefined
					? Effect.succeed({
							defaultPackageId: "portrait-package",
						})
					: Effect.fail(harness.startupFailure),
			),
		),
	};
});

vi.mock("~/game-catalog/fx/loadGameDirectoryFx", async () => {
	const { Effect } = await import("effect");
	return {
		loadGameDirectoryFx: ({ packageId }: { readonly packageId: string }) =>
			Effect.suspend(() => {
				harness.loadedPackageIds.push(packageId);
				return harness.loadFailure === undefined
					? Effect.succeed({
							payload,
						})
					: Effect.fail(harness.loadFailure);
			}),
	};
});

const registries: AtomRegistry.AtomRegistry[] = [];

beforeEach(() => {
	harness.loadFailure = undefined;
	harness.startupFailure = undefined;
	harness.loadedPackageIds.length = 0;
});

afterEach(() => {
	for (const registry of registries.splice(0)) registry.dispose();
});

describe("AboutPortraitImagesAtom", () => {
	it("keeps About usable after failed startup without attempting a package load", async () => {
		harness.startupFailure = new Error("default package admission failed");
		const registry = AtomRegistry.make({
			defaultIdleTTL: 400,
			scheduleTask,
		});
		registries.push(registry);
		registry.mount(AboutPortraitImagesAtom);
		await vi.waitFor(() => {
			const result = registry.get(AboutPortraitImagesAtom);
			expect(AsyncResult.isSuccess(result) && !result.waiting).toBe(true);
		});
		expect(registry.get(AboutPortraitImagesAtom)).toMatchObject({
			value: [],
		});
		expect(harness.loadedPackageIds).toEqual([]);
	});
});

beforeAll(() => {
	Effect.runSync(RendererRuntime.installFx(TestRendererLayer));
	RendererRuntime.runSync(Effect.void);
});

afterAll(() => RendererRuntime.dispose());
