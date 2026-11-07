// @vitest-environment jsdom
import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { StudioProjectAtom } from "~/authoring-session/atom/StudioProjectAtom";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { projectCommitFn } from "~/project-authoring/fn/projectCommitFn";
import { serializeProjectFn } from "~/project-authoring/fn/serializeProjectFn";

import type { TestStudioProjectTransport } from "~test/support/type/TestStudioProjectTransport";
import { createFixtureFn } from "./ItemListView.shortcuts.test/fixture";

let fixture: Awaited<ReturnType<typeof createFixtureFn>> | undefined;
afterEach(async () => {
	await fixture?.closeFn();
	fixture = undefined;
	vi.restoreAllMocks();
});

it("optimizes the complete filtered catalogue in one revision and settles an admitted write after list retirement", async () => {
	fixture = await createFixtureFn();
	const f = fixture;
	const projectAtom = StudioProjectAtom("view-a");
	const readProjectFn = () => {
		const project = RendererAtomRegistry.get(projectAtom);
		if (project === undefined) throw new Error("Missing test project.");
		return project;
	};
	const original = readProjectFn();
	const template = original.config.itemById.get("water");
	if (template === undefined) throw new Error("Missing fixture Item.");
	const items = new Map(original.config.itemById);
	for (const uid of [
		"water",
		"stone",
	]) {
		items.set(
			uid,
			ItemSchema.parse({
				...template,
				uid,
				title: uid,
				interval: [
					{
						uid: "interval",
						intervalMs: 100,
						lines: [
							{
								uid: `${uid}-line`,
								title: "Time",
								input: [],
								weight: 1,
								outcome: {
									type: "roll",
									roll: [
										{
											chance: 1,
											outcome: [
												{
													type: "time",
													time: 720,
												},
											],
										},
									],
								},
							},
						],
					},
				],
			}),
		);
	}
	const source = {
		...original,
		config: {
			...original.config,
			itemById: items,
		},
	};
	await act(async () =>
		RendererAtomRegistry.set(projectAtom, {
			replacement: source,
		}),
	);
	expect(f.host.querySelector('[data-item-uid="stone"]')).toBeNull();
	const gate = Promise.withResolvers<void>();
	const writeFn = vi.fn(async (request: TestStudioProjectTransport.ReplaceConfigRequest) => {
		await gate.promise;
		return {
			type: "success" as const,
			value: serializeProjectFn(
				projectCommitFn(
					{
						...source,
						title: source.config.meta.title,
						revision: source.revision + 1,
						config: prepareGameConfigFn(GameConfigSchema.parse(request.config)),
					},
					source.revision,
				),
			),
		};
	});
	const bridge: unknown = Reflect.get(globalThis, "serakki");
	if (typeof bridge !== "object" || bridge === null) throw new Error("Missing bridge.");
	const studio: unknown = Reflect.get(bridge, "studio");
	if (typeof studio !== "object" || studio === null) throw new Error("Missing Studio.");
	Object.assign(studio, {
		replaceConfigFn: writeFn,
	});
	const optimizeFn = () => {
		const button = f.host.querySelector<HTMLButtonElement>(
			'[data-action="optimize all items"]',
		);
		if (button === null) throw new Error("Missing Optimize.");
		button.click();
	};
	try {
		await act(async () => {
			optimizeFn();
			optimizeFn();
		});
		await vi.waitFor(() => expect(writeFn).toHaveBeenCalledOnce());
		expect(writeFn.mock.calls[0]?.[0].expectedRevision).toBe(source.revision);
		const candidate = GameConfigSchema.parse(writeFn.mock.calls[0]?.[0].config);
		const expectedInterval = [
			{
				uid: "interval",
				type: "sequence",
				intervalMs: 100,
				outcome: [
					{
						type: "time",
						time: 720,
					},
				],
			},
		];
		expect(candidate.items.water.interval).toEqual(expectedInterval);
		expect(candidate.items.stone.interval).toEqual(expectedInterval);
		expect(candidate.spaces).toEqual(original.config.spaces);
		await f.navigateFn("/desktop/studio/view-a/project");
		await act(async () => gate.resolve());
		await vi.waitFor(() => expect(readProjectFn().revision).toBe(source.revision + 1));
		expect(readProjectFn().config.itemById.get("stone")?.interval).toEqual(expectedInterval);
		expect(f.router.state.location.pathname).toBe("/desktop/studio/view-a/project");
		await f.navigateFn("/desktop/studio/view-a/items/list?query=water");
		await act(async () => optimizeFn());
		await vi.waitFor(() => expect(f.host.textContent).toContain("Optimized 0 Items."));
		expect(writeFn).toHaveBeenCalledOnce();
		expect(readProjectFn().revision).toBe(source.revision + 1);
	} finally {
		await act(async () => gate.resolve());
	}
});
