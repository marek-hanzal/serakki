import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { StudioTestUids as U } from "~test/project-authoring/support/studioTestPayload";
import { timeConditions } from "~test/condition/support/timeConditions";
// @vitest-environment jsdom
import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { projectCommitFn } from "~studio/project-authoring/fn/projectCommitFn";
import { serializeProjectFn } from "~studio/project-authoring/fn/serializeProjectFn";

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
	const template = original.config.itemById.get(U.water);
	if (template === undefined) throw new Error("Missing fixture Item.");
	const items = new Map(original.config.itemById);
	for (const [uid, title, intervalUid, logic] of [
		[
			U.water,
			"water",
			1201,
			{
				daytime: 1001,
				daytimeRuleSet: 1002,
				nighttime: 1003,
				nighttimeRuleSet: 1004,
			},
		],
		[
			6101,
			"stone",
			1202,
			{
				daytime: 2101,
				daytimeRuleSet: 2102,
				nighttime: 2103,
				nighttimeRuleSet: 2104,
			},
		],
	] as const) {
		items.set(
			uid,
			ItemSchema.parse({
				...template,
				uid,
				title,
				...timeConditions(logic),
				interval: [
					{
						uid: intervalUid,
						intervalMs: 100,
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
	expect(f.host.querySelector('[data-item-uid="6101"]')).toBeNull();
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
	const bridge: unknown = Reflect.get(globalThis, "serakkiStudio");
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
		const expectedInterval = source.config.itemById.get(U.water)?.interval;
		expect(candidate.items[U.water].interval).toEqual(expectedInterval);
		expect(candidate.items[6101].interval).toEqual(source.config.itemById.get(6101)?.interval);
		expect(candidate.spaces).toEqual(serializeGameConfigFn(original.config).spaces);
		await f.navigateFn("/desktop/studio/view-a/project");
		await act(async () => gate.resolve());
		await vi.waitFor(() => expect(readProjectFn().revision).toBe(source.revision + 1));
		expect(readProjectFn().config.itemById.get(6101)?.interval).toEqual(
			source.config.itemById.get(6101)?.interval,
		);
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
