import { ElectronRendererLayer } from "~/application-runtime/layer/ElectronRendererLayer";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { Effect } from "effect";
// @vitest-environment jsdom
import { afterAll, beforeAll, expect, it } from "vitest";

import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { createFixture } from "~test/authoring-session/ui/AuthoringSaveLifecycle.test/fixture";

it.each([
	"item",
	"project",
] as const)("finishes a mounted %s save with its terminal callback", async (kind) => {
	const fixture = await createFixture(kind);
	await fixture.finish();
	expect(fixture.onSavedFn).toHaveBeenCalledOnce();
});

it.each([
	[
		"item",
		"unmount",
	],
	[
		"item",
		"replace",
	],
	[
		"project",
		"unmount",
	],
	[
		"project",
		"replace",
	],
] as const)(
	"publishes a pending %s save without its old terminal callback after %s",
	async (kind, mode) => {
		const fixture = await createFixture(kind);
		await fixture.leave(mode);
		await fixture.finish();
		expect(
			RendererAtomRegistry.get(EditorProjectAtom(fixture.project.projectId))?.revision,
		).toBe(1);
		expect(fixture.onSavedFn).not.toHaveBeenCalled();
	},
);

it.each([
	[
		"item",
		"discard",
	],
	[
		"project",
		"discard",
	],
	[
		"item",
		"unmount",
	],
	[
		"project",
		"unmount",
	],
	[
		"item",
		"replace",
	],
	[
		"project",
		"replace",
	],
] as const)(
	"never admits a retired %s submit after %s during validation",
	async (kind, retirement) => {
		const fixture = await createFixture(kind, "validation");
		if (retirement === "discard") await fixture.discardAndEditFn();
		else await fixture.leave(retirement);
		expect(await fixture.releaseValidationFn()).toBe(false);
		expect(fixture.write).not.toHaveBeenCalled();
		expect(fixture.onSavedFn).not.toHaveBeenCalled();
		if (retirement === "discard") expect(fixture.readTitleFn()).toBe("Successor draft");
	},
);

it.each([
	"item",
	"project",
] as const)(
	"recovers a typed IPC %s revision rejection with an exact fresh confirmed write",
	async (kind) => {
		const fixture = await createFixture(kind, "conflict");
		expect(fixture.readTitleFn()).toBe("Saved title");
		expect(fixture.write).toHaveBeenCalledTimes(1);
		await fixture.confirmFn();
		expect(fixture.write).toHaveBeenCalledTimes(2);
		expect(fixture.write).toHaveBeenLastCalledWith(
			expect.objectContaining({
				expectedRevision: 1,
			}),
		);
		const current = RendererAtomRegistry.get(EditorProjectAtom(fixture.project.projectId));
		expect(current?.config.itemById.get("stone")?.title).toBe("Agent stone");
		expect(current?.config.meta.board).toEqual({
			width: 21,
			height: 22,
		});
		if (kind === "project")
			expect(fixture.write).toHaveBeenLastCalledWith(
				expect.objectContaining({
					config: expect.objectContaining({
						meta: expect.objectContaining({
							title: "Saved title",
							board: {
								width: 21,
								height: 22,
							},
						}),
					}),
				}),
			);
		expect(fixture.onSavedFn).toHaveBeenCalledOnce();
	},
);

beforeAll(() => {
	Effect.runSync(RendererRuntime.installFx(ElectronRendererLayer));
	RendererRuntime.runSync(Effect.void);
});
afterAll(() => RendererRuntime.dispose());
