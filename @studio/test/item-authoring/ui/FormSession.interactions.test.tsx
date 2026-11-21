// @vitest-environment jsdom
import { item, render, setFixtureItem, state, U } from "./FormSession.test/fixture";
import { act } from "react";
import { describe, expect, it, vi } from "vitest";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { InteractionsSection } from "~studio/item-authoring/ui/InteractionsSection";
import { useFormSession } from "~studio/item-authoring/ui/useFormSession";

describe("item section form session", () => {
	it("preserves interaction identity through Discard and hidden directions and direct Outcomes through Save", async () => {
		let session: ReturnType<typeof useFormSession> | undefined;
		const selectIndexFn = vi.fn();
		const Probe = ({ direction }: { readonly direction: "apply" | "receive" }) => {
			session = useFormSession();
			return (
				<InteractionsSection
					direction={direction}
					onSelectedIndexChangeFn={selectIndexFn}
				/>
			);
		};
		const configured = ItemSchema.parse({
			...item,

			interactions: [
				{
					uid: U.applyFirst,
					on: "apply",
					selector: {
						type: "any",
					},
					dragged: {
						type: "sequence",
						available: U.daytime,
						outcome: [
							{
								type: "time",
								timeOfDayMs: 43_200_000,
							},
						],
					},
					receiver: {
						type: "sequence",
						available: U.daytime,
						outcome: [
							{
								type: "time",
								timeOfDayMs: 43_200_000,
							},
						],
					},
				},
				{
					uid: U.receive,
					on: "receive",
					selector: {
						type: "any",
					},
					receiver: {
						type: "sequence",
						outcome: [
							{
								type: "time",
								timeOfDayMs: 43_200_000,
							},
						],
					},
				},
				{
					uid: U.applyLast,
					on: "apply",
					selector: {
						type: "any",
					},
					dragged: {
						type: "sequence",
						available: U.daytime,
						outcome: [
							{
								type: "time",
								timeOfDayMs: 43_200_000,
							},
						],
					},
				},
				{
					uid: U.applySelected,
					on: "apply",
					selector: {
						type: "any",
					},
				},
			],
		});
		setFixtureItem(configured);
		state.saveItem.mockImplementation(async ({ item: saved }) => saved);
		const { container, renderSection } = await render(<Probe direction="apply" />);
		const clickFn = async (selector: string) => {
			const button = container.querySelector<HTMLButtonElement>(selector);
			if (button === null) throw new Error(`Missing interaction control: ${selector}`);
			await act(async () => button.click());
		};
		const outer = '[data-ui="StudioCollectionPanel"][data-ui-title="Apply"]';
		const rowFn = (index: number) =>
			`${outer} [data-ui="StudioCollectionPanelOption"][data-ui-present="true"][data-ui-index="${index}"]`;
		const apply = <Probe direction="apply" />;
		await renderSection(apply, "apply");
		await clickFn(`${rowFn(0)} [data-ui="StudioCollectionMoveDown"]`);
		expect(session?.form.state.values.interactions).toEqual([
			configured.interactions![2],
			configured.interactions![1],
			configured.interactions![0],
			configured.interactions![3],
		]);
		expect(selectIndexFn).toHaveBeenLastCalledWith(2);
		await clickFn('[data-action="discard changes"]');
		expect(session?.form.state.values.interactions).toEqual(configured.interactions);
		await renderSection(apply, "apply", 0);
		await clickFn(`${rowFn(0)} [data-ui="StudioCollectionRemove"]`);
		await renderSection(apply, "apply", 2);
		expect(session?.form.state.values.interactions?.[2].uid).toBe(U.applySelected);
		await clickFn('[data-action="discard changes"]');
		expect(state.navigate).toHaveBeenLastCalledWith(
			expect.objectContaining({
				params: expect.objectContaining({
					sectionId: "apply",
				}),
				search: expect.objectContaining({
					interaction: 3,
				}),
			}),
		);
		expect(session?.form.state.values.interactions).toEqual(configured.interactions);
		await clickFn(`${outer} [data-ui="StudioCollectionAdd"]`);
		await renderSection(apply, "apply", 4);
		await clickFn('[data-action="discard changes"]');
		expect(state.navigate).toHaveBeenLastCalledWith(
			expect.objectContaining({
				search: expect.objectContaining({
					interaction: undefined,
				}),
			}),
		);
		await renderSection(apply, "apply", 0);
		await clickFn(`${rowFn(0)} [data-action^="edit "]`);
		const draggedBranch = '[data-ui="StudioInteractionBranch"][data-branch="dragged"]';
		const clear = `${draggedBranch} [data-action="clear line outcomes"]`;
		await clickFn(clear);
		expect(session?.form.state.values.interactions?.[0]).not.toHaveProperty("dragged");
		await clickFn('[data-action="discard changes"]');
		expect(session?.form.state.values.interactions).toEqual(configured.interactions);
		await clickFn(clear);
		await clickFn(`${draggedBranch} [data-action="open line outcomes"]`);
		await clickFn('[data-ui="StudioAddChoiceOption"][data-ui-id="sequence"]');
		const outcomes = '[data-ui="StudioCollectionPanel"][data-ui-title="Outcomes"]';
		await clickFn(`${outcomes} [data-action="create collection entry"]`);
		await clickFn('[data-ui="StudioAddChoiceOption"][data-ui-id="time"]');
		expect(session?.form.state.values.interactions?.[0].dragged).toMatchObject({
			type: "sequence",
			outcome: [
				{
					type: "time",
				},
			],
		});
		expect(session?.form.state.values.interactions?.slice(1)).toEqual(
			configured.interactions?.slice(1),
		);
		await clickFn(clear);
		expect(session?.form.state.values.interactions?.[0]).not.toHaveProperty("dragged");
		expect(session?.form.state.values.interactions?.[0].receiver).toEqual(
			configured.interactions?.[0].receiver,
		);
		await clickFn(`${rowFn(0)} [data-ui="StudioCollectionRemove"]`);
		expect(session?.form.state.values.interactions).toEqual(configured.interactions?.slice(1));
		expect(selectIndexFn).toHaveBeenLastCalledWith(1);
		await renderSection(<Probe direction="receive" />, "receive");
		await clickFn('[data-action="disable receive"]');
		expect(session?.form.state.values.interactions).toEqual(configured.interactions?.slice(2));
		await renderSection(apply, "apply", 0);
		await clickFn(clear);
		expect(session?.form.state.values.interactions?.[0]).not.toHaveProperty("dragged");
		await clickFn(`${rowFn(0)} [data-ui="StudioCollectionMoveDown"]`);
		const { dragged: _, ...clearedInteraction } = configured.interactions![2];
		const savedInteractions = [
			configured.interactions![3],
			clearedInteraction,
		];
		expect(session?.form.state.values.interactions).toEqual(savedInteractions);
		await act(async () => {
			await state.unsavedSession?.saveFn();
		});
		expect(state.saveItem).toHaveBeenCalledOnce();
		expect(state.saveItem.mock.lastCall?.[0].item.interactions).toEqual(savedInteractions);
		expect(state.saveItem.mock.lastCall?.[0].item.interval).toEqual(configured.interval);
	});
});
