// long-file: 348 lines; one retained-draft workflow: local Conditions, Counters and Production copies must stay linked across sections until a single Save.
// @vitest-environment jsdom
import {
	changeInput,
	item,
	render,
	selectCounterFn,
	setFixtureItem,
	state,
	U,
} from "./FormSession.test/fixture";
import { act } from "react";
import { expect, it } from "vitest";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { ConditionsSection } from "~studio/item-authoring/ui/ConditionsSection";
import { ItemCountersControl } from "~studio/item-authoring/ui/ItemCountersControl";
import { ProductionSection } from "~studio/item-authoring/ui/ProductionSection";
import { TimerSection } from "~studio/item-authoring/ui/TimerSection";
import { useFormSession } from "~studio/item-authoring/ui/useFormSession";

it("keeps unsaved local references together through Save", async () => {
	let session: ReturnType<typeof useFormSession> | undefined;
	const Probe = ({
		section = "interval",
	}: {
		readonly section?: "interval" | "production" | "conditions" | "counters";
	}) => {
		session = useFormSession();
		if (section === "counters") return <ItemCountersControl />;
		if (section === "conditions") return <ConditionsSection />;
		return section === "production" ? <ProductionSection /> : <TimerSection />;
	};
	const configured = ItemSchema.parse({
		...item,
		interval: [
			{
				uid: U.interval,
				intervalMs: 100,
				type: "sequence",
				outcome: [],
			},
		],
		production: {
			lines: [
				{
					uid: U.originalProduction,
					runWhile: U.daytime,
					title: "Original",
					input: [],
					outcome: {
						type: "sequence",
						outcome: [],
					},
					runtimeMs: 1_000,
				},
			],
		},
	});
	setFixtureItem(configured);
	const { container, renderSection } = await render(<Probe />);
	await renderSection(<Probe section="production" />, "production");
	await act(async () =>
		container.querySelector<HTMLButtonElement>('[data-action="open production list"]')!.click(),
	);
	await act(async () =>
		container
			.querySelector<HTMLButtonElement>(
				'[data-ui="StudioCollectionPanel"][data-ui-title="Production"] [data-ui="StudioCollectionPanelOption"][data-ui-present="true"][data-ui-index="0"] [data-action^="edit "]',
			)!
			.click(),
	);
	const openRunWhile = container.querySelector<HTMLButtonElement>(
		'[data-ui="ProductionFields"] [data-action="edit condition run while"]',
	);
	if (openRunWhile === null) throw new Error("Missing Production Run while editor.");
	const rulesPanel =
		'[data-ui="StudioCollectionPanel"][data-ui-title="Rules"] > fieldset[data-ui-present="true"]';
	const chooseTimeRuleFn = async () => {
		const choice = container.querySelector<HTMLButtonElement>(
			`${rulesPanel} [data-action="choose time of day range"]`,
		);
		if (choice === null) throw new Error("Missing direct Rule creation.");
		await act(async () => choice.click());
	};
	await act(async () => openRunWhile.click());
	expect(container.querySelector(`${rulesPanel} [data-ui="ConditionTree"]`)).not.toBeNull();
	expect(container.querySelector('[data-ui-title="Conditions"]')).toBeNull();
	expect(session?.value.conditions).toHaveLength(configured.conditions.length);
	expect(session?.value.production?.lines[0].runWhile).toBe(U.daytime);
	await act(async () =>
		container
			.querySelector<HTMLButtonElement>(
				'[data-ui="ProductionFields"] [data-action="clear condition run while"]',
			)!
			.click(),
	);
	expect(session?.value.production?.lines[0].runWhile).toBeUndefined();
	await act(async () => openRunWhile.click());
	expect(session?.value.conditions).toHaveLength(configured.conditions.length);
	await chooseTimeRuleFn();
	const firstDraftUid = session?.value.production?.lines[0].runWhile;
	expect(firstDraftUid).toBeTruthy();
	await act(async () =>
		session?.updateFn((current) => ({
			...current,
			production: current.production && {
				...current.production,
				lines: current.production.lines.map((line, index) =>
					index === 0
						? {
								...line,
								available: firstDraftUid,
							}
						: line,
				),
			},
		})),
	);
	await act(async () =>
		container
			.querySelector<HTMLButtonElement>(
				'[data-ui="ProductionFields"] [data-action="clear condition available"]',
			)!
			.click(),
	);
	expect(session?.value.production?.lines[0].available).toBeUndefined();
	expect(session?.value.conditions.some(({ uid }) => uid === firstDraftUid)).toBe(true);
	await act(async () =>
		container
			.querySelector<HTMLButtonElement>(
				'[data-ui="ProductionFields"] [data-action="clear condition run while"]',
			)!
			.click(),
	);
	expect(session?.value.conditions.some(({ uid }) => uid === firstDraftUid)).toBe(false);
	await act(async () => openRunWhile.click());
	await chooseTimeRuleFn();
	const conditionUid = session?.value.production?.lines[0].runWhile;
	if (session === undefined || conditionUid === undefined)
		throw new Error("Missing draft Condition.");
	expect(configured.conditions.some(({ uid }) => uid === conditionUid)).toBe(false);
	expect(session.value.conditions.at(-1)).toMatchObject({
		uid: conditionUid,
		root: {
			type: "time",
		},
	});
	expect(container.querySelector('[data-ui="RuleFields"]')).not.toBeNull();
	expect(state.saveItem).not.toHaveBeenCalled();
	await renderSection(<Probe section="counters" />, "identity");
	await act(async () =>
		container
			.querySelector<HTMLButtonElement>('[data-action="open item initial counters"]')!
			.click(),
	);
	const addCounter = container.querySelector<HTMLButtonElement>(
		'[data-ui="StudioCollectionPanel"][data-ui-title="Initial Counters"] [data-action="create collection entry"]',
	);
	if (addCounter === null) throw new Error("Missing Add Counter.");
	await act(async () => addCounter.click());
	const chooseCounter = container.querySelector<HTMLButtonElement>(
		'[data-action="choose owner charge"]',
	);
	if (chooseCounter === null) throw new Error("Missing catalogue initial Counter choice.");
	await act(async () => chooseCounter.click());
	expect(
		container.querySelector('[data-ui="CounterFields"] [data-ui-invalid="true"]'),
	).toBeNull();
	const counterUid = session.value.counters[0]?.uid;
	if (counterUid === undefined) throw new Error("Missing draft Counter.");
	for (const [field, value] of [
		[
			"initial",
			"4",
		],
		[
			"min",
			"0",
		],
		[
			"max",
			"10",
		],
	]) {
		const input = container.querySelector<HTMLInputElement>(
			`input[name="counter-${counterUid}-${field}"]`,
		);
		if (input === null) throw new Error(`Missing Counter ${field} input.`);
		await changeInput(input, value);
	}
	expect((configured.counters ?? []).some(({ uid }) => uid === counterUid)).toBe(false);
	const counterConditionIndex = session.value.conditions.findIndex(
		({ uid }) => uid === conditionUid,
	);
	await act(async () =>
		session?.updateFn((current) => ({
			...current,
			conditions: current.conditions.map((condition, index) =>
				index === counterConditionIndex
					? {
							...condition,
							root: {
								type: "counter",
								counterUid: 0,
								min: 1,
								minInclusive: true,
								maxInclusive: true,
								not: false,
							},
						}
					: condition,
			),
		})),
	);
	await renderSection(<Probe section="conditions" />, "conditions", undefined, conditionUid);
	await act(async () =>
		container
			.querySelector<HTMLButtonElement>(
				'[data-ui="ConditionTree"] [data-action^="edit counter"]',
			)!
			.click(),
	);
	await selectCounterFn(container, "Owner charge", '[data-ui="CounterRuleFields"]');
	expect(session.value.conditions[counterConditionIndex].root).toMatchObject({
		type: "counter",
		counterUid,
	});
	expect(state.saveItem).not.toHaveBeenCalled();

	await renderSection(<Probe section="counters" />, "identity");
	await act(async () =>
		container
			.querySelector<HTMLButtonElement>('[data-action="open item initial counters"]')!
			.click(),
	);
	const initialPanel = '[data-ui="StudioCollectionPanel"][data-ui-title="Initial Counters"]';
	const [initialCounter] = session.value.counters;
	expect(initialCounter).toMatchObject({
		uid: counterUid,
		initial: 4,
		min: 0,
		max: 10,
	});
	const trash = container.querySelector<HTMLButtonElement>(
		`${initialPanel} [data-ui="StudioCollectionRemove"]`,
	);
	// biome-ignore lint/plugin/review-if-heavy-block: These lookups independently validate controls at separate stages of the retained draft workflow.
	if (trash === null) throw new Error("Missing initial Counter trash.");
	expect(trash.disabled).toBe(false);
	await act(async () => trash.click());
	expect(session.value.counters).toEqual([]);
	expect(session.value.conditions[counterConditionIndex].root).toMatchObject({
		counterUid,
	});
	await act(async () =>
		session?.editFn({
			counters: [
				initialCounter,
			],
		}),
	);

	await renderSection(<Probe section="production" />, "production");
	await act(async () =>
		container.querySelector<HTMLButtonElement>('[data-action="open production list"]')!.click(),
	);
	await act(async () =>
		session?.updateFn((current) => ({
			...current,
			production: current.production && {
				...current.production,
				lines: current.production.lines.map((line, index) =>
					index === 0
						? {
								...line,
								available: U.daytime,
							}
						: line,
				),
			},
		})),
	);
	const duplicateProduction = container.querySelector<HTMLButtonElement>(
		'[data-ui="StudioCollectionPanel"][data-ui-title="Production"] [data-ui="StudioCollectionDuplicate"]',
	);
	if (duplicateProduction === null) throw new Error("Missing duplicate Production control.");
	await act(async () => duplicateProduction.click());
	const productionUid = session?.value.production?.lines[1].uid;
	expect(productionUid).toBeTruthy();
	expect(productionUid).not.toBe(U.originalProduction);
	expect(session?.value.production?.lines[1]).toMatchObject({
		title: "Original",
	});
	const recipeTitle = container.querySelector<HTMLInputElement>('input[name="production.title"]');
	if (recipeTitle === null) throw new Error("Missing Production Line editor.");
	await changeInput(recipeTitle, "Copied recipe");
	const durationInput = container.querySelector<HTMLInputElement>(
		'[data-ui="ProductionFields"] [data-ui="StudioDurationControlInput"]',
	)!;
	await changeInput(durationInput, "2.5");
	expect(session?.value.production?.lines[0].runtimeMs).toBe(1000);
	expect(session?.value.production?.lines[1].runtimeMs).toBe(2500);
	expect(session?.value.production?.lines[0].title).toBe("Original");
	await act(async () => {
		expect(await session?.saveFn()).toBe(true);
	});
	const saved = state.saveItem.mock.lastCall?.[0].item;
	if (saved === undefined) throw new Error("Missing saved Item.");
	expect(saved.production?.lines[0]?.runWhile).toBe(conditionUid);
	expect(saved.production?.lines[0]?.available).toBe(U.daytime);
	expect(saved.production?.lines[1]).toMatchObject({
		uid: productionUid,
		available: U.daytime,
		runWhile: conditionUid,
		title: "Copied recipe",
		runtimeMs: 2500,
	});
	expect(saved.counters).toEqual([
		expect.objectContaining({
			uid: counterUid,
			initial: 4,
			min: 0,
			max: 10,
		}),
	]);
	expect(saved.conditions?.[counterConditionIndex]).toMatchObject({
		uid: conditionUid,
		root: {
			type: "counter",
			counterUid,
		},
	});
	await renderSection(<Probe section="production" />, "production");
	await act(async () =>
		container.querySelector<HTMLButtonElement>('[data-action="open production list"]')!.click(),
	);
	const removeProduction = container.querySelector<HTMLButtonElement>(
		'[data-ui="StudioCollectionPanel"][data-ui-title="Production"] [data-ui="StudioCollectionPanelOption"][data-ui-index="1"] [data-ui="StudioCollectionRemove"]',
	);
	if (removeProduction === null) throw new Error("Missing remove Production control.");
	await act(async () => removeProduction.click());
	expect(session?.value.production?.lines.map(({ uid }) => uid)).toEqual([
		U.originalProduction,
	]);
	await act(async () => {
		expect(await session?.saveFn()).toBe(true);
	});
});
