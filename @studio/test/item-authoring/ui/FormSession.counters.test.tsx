// long-file: 309 lines; one catalogue Counter suite: its scenarios pick initial, Rule and Outcome Counters through the same Item draft fixture and catalogue pickers.
// @vitest-environment jsdom
import {
	item,
	projectFn,
	render,
	selectCounterFn,
	setFixtureItem,
	state,
	U,
} from "./FormSession.test/fixture";
import { act } from "react";
import { describe, expect, it } from "vitest";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { ConditionsSection } from "~studio/item-authoring/ui/ConditionsSection";
import { InteractionsSection } from "~studio/item-authoring/ui/InteractionsSection";
import { ItemCountersControl } from "~studio/item-authoring/ui/ItemCountersControl";
import { useFormSession } from "~studio/item-authoring/ui/useFormSession";

describe("item section form session", () => {
	it("can remove initial equipment while keeping catalogue Counters available to a new Item Rule", async () => {
		state.project = {
			...projectFn(),
			config: {
				...projectFn().config,
				itemById: new Map(),
				groups: [
					{
						uid: U.charged,
						title: "charged items",
					},
				],
			},
		};
		let session: ReturnType<typeof useFormSession>;
		const Probe = () => {
			session = useFormSession();
			return <ItemCountersControl />;
		};
		const { container, renderSection } = await render(<Probe />, true);
		const clickFn = async (selector: string) => {
			const button = container.querySelector<HTMLButtonElement>(selector);
			if (button === null) throw new Error(`Missing button ${selector}.`);
			await act(async () => button.click());
		};
		await act(async () => {
			session.editFn({
				conditions: [
					{
						uid: U.stock,
						title: "Stock",
						root: {
							type: "counter",
							counterUid: 0,
							min: 1,
							minInclusive: true,
							maxInclusive: true,
							not: false,
						},
					},
				],
			});
			session.editFn({
				interval: [
					{
						uid: U.interval,
						intervalMs: 100,
						type: "sequence",
						available: U.stock,
						outcome: [
							{
								type: "remove",
							},
						],
					},
				],
			});
		});

		await clickFn('[data-action="open item initial counters"]');
		const countersPanel = '[data-ui="StudioCollectionPanel"][data-ui-title="Initial Counters"]';
		await clickFn(`${countersPanel} [data-action="create collection entry"]`);
		await clickFn('[data-action="choose owner charge"]');
		expect(session!.value.counters).toHaveLength(1);
		expect(session!.value.conditions[0].root).toMatchObject({
			counterUid: 0,
		});
		await clickFn(`${countersPanel} [data-action="remove collection entry"]`);
		expect(session!.value.counters).toEqual([]);
		const Conditions = () => {
			session = useFormSession();
			return <ConditionsSection />;
		};
		await renderSection(<Conditions />, "conditions");
		await clickFn('[data-ui="ConditionTree"] [data-action^="edit counter"]');
		await selectCounterFn(container, "Owner charge", '[data-ui="CounterRuleFields"]');
		expect(session!.value.conditions[0].root).toMatchObject({
			counterUid: U.sharedCharge,
		});
		expect(session!.value.counters).toEqual([]);
		expect(state.saveItem).not.toHaveBeenCalled();
	});

	it("keeps the initial Counter editor on the Counter just added or moved", async () => {
		setFixtureItem(
			ItemSchema.parse({
				...item,
				counters: [
					{
						uid: U.sharedCharge,
						initial: 1,
						min: 0,
					},
				],
			}),
		);
		const { container } = await render(<ItemCountersControl />);
		const clickFn = async (selector: string) => {
			const button = container.querySelector<HTMLButtonElement>(selector);
			if (button === null) throw new Error(`Missing button ${selector}.`);
			await act(async () => button.click());
		};
		const countersPanel = '[data-ui="StudioCollectionPanel"][data-ui-title="Initial Counters"]';
		const editorFn = () =>
			container.querySelector<HTMLInputElement>(
				'[data-ui="StudioCollectionEntryFrame"][data-ui-present="true"] input[name$="-initial"]',
			)?.name;
		await clickFn('[data-action="open item initial counters"]');
		await clickFn(`${countersPanel} [data-ui="StudioCollectionAdd"]`);
		await clickFn('[data-action="choose target charge"]');
		expect(editorFn()).toBe(`counter-${U.targetCharge}-initial`);
		await clickFn(
			`${countersPanel} [data-ui="StudioCollectionPanelOption"][data-ui-present="true"][data-ui-index="1"] [data-ui="StudioCollectionMoveUp"]`,
		);
		expect(editorFn()).toBe(`counter-${U.targetCharge}-initial`);
	});

	it("binds catalogue Counters to a counterpart branch with Item and Group selectors", async () => {
		const owner = ItemSchema.parse({
			...item,
			counters: [
				{
					uid: U.sharedCharge,
					initial: 1,
					min: 0,
				},
			],
			conditions: [
				{
					uid: U.chargedCondition,
					title: "Charged",
					root: {
						type: "counter",
						counterUid: U.sharedCharge,
						min: 1,
					},
				},
			],
			interactions: [
				{
					uid: U.applyCharge,
					on: "apply",
					selector: {
						type: "item",
						itemUid: U.target,
					},
					receiver: {
						type: "sequence",
						available: U.chargedCondition,
						outcome: [
							{
								type: "counter",
								counterUid: U.sharedCharge,
								delta: -1,
							},
						],
					},
				},
			],
		});
		const target = ItemSchema.parse({
			...item,
			uid: U.target,
			conditions: [],
			title: "Target",
			groups: [
				U.charged,
			],
			counters: [
				{
					uid: U.sharedCharge,
					initial: 1,
					min: 0,
				},
				{
					uid: U.targetCharge,
					initial: 1,
					min: 0,
				},
			],
		});
		setFixtureItem(owner);
		setFixtureItem(target);
		setFixtureItem({
			...target,
			uid: U.peer,
			title: "Peer",
			counters: target.counters?.slice(0, 1),
		});
		let session: ReturnType<typeof useFormSession> | undefined;
		const Probe = () => {
			session = useFormSession();
			return (
				<InteractionsSection
					direction="apply"
					onSelectedIndexChangeFn={() => undefined}
				/>
			);
		};
		const { container, renderSection } = await render(<Probe />);
		await renderSection(<Probe />, "apply", 0);
		const clickFn = async (selector: string, text?: string) => {
			const button = Array.from(
				container.querySelectorAll<HTMLButtonElement>(selector),
			).findLast((button) => text === undefined || button.textContent.includes(text));
			if (button === undefined) throw new Error(`Missing counterpart control ${selector}.`);
			await act(async () => button.click());
		};
		await clickFn('[data-ui-title="Apply"] [data-action^="edit apply"]');
		await clickFn(
			'[data-ui="StudioInteractionBranch"][data-branch="receiver"] [data-action="open line outcomes"]',
		);
		await clickFn('[data-ui-title="Outcomes"] [data-action^="edit outcome"]');
		await selectCounterFn(container, "Target charge");
		expect(session?.value.interactions?.[0].receiver).toMatchObject({
			outcome: [
				{
					type: "counter",
					counterUid: U.targetCharge,
					delta: -1,
				},
			],
		});
		await clickFn('[data-action="edit condition available"]', "View rules");
		await clickFn('[data-ui="ConditionTree"] [data-action^="edit counter"]');
		expect(container.querySelector('[data-ui="ConditionTree"]')?.textContent).toContain(
			"Owner charge",
		);
		await selectCounterFn(container, "Target charge", '[data-ui="CounterRuleFields"]');
		expect(session?.value.conditions[0].root).toMatchObject({
			counterUid: U.targetCharge,
		});
		expect(container.querySelector('[data-ui="ConditionTree"]')?.textContent).toContain(
			"Target charge",
		);
		await act(async () =>
			session?.updateFn((current) => ({
				...current,
				interactions: current.interactions?.map((rule) => ({
					...rule,
					selector: {
						type: "group",
						groupUid: U.charged,
					},
					receiver: {
						type: "sequence",
						available: rule.receiver?.available,
						outcome: [
							{
								type: "counter",
								counterUid: U.sharedCharge,
								delta: -1,
							},
						],
					},
				})),
			})),
		);
		await selectCounterFn(container, "Target charge", '[data-ui="CounterRuleFields"]');
		await act(async () => {
			// Use a UID absent from the owner to exercise the dormant reference at Save.
			session?.updateFn((current) => ({
				...current,
				conditions: current.conditions.map((condition, index) =>
					index === 0
						? {
								...condition,
								root: {
									type: "counter",
									counterUid: U.targetCharge,
									min: 1,
									minInclusive: true,
									maxInclusive: true,
									not: false,
								},
							}
						: condition,
				),
			}));
		});
		await act(async () => {
			await state.unsavedSession?.saveFn();
		});
		expect(state.saveItem).toHaveBeenCalledOnce();
		expect(state.saveItem.mock.lastCall?.[0].item?.conditions?.[0]?.root).toMatchObject({
			counterUid: U.targetCharge,
		});
	});
});
