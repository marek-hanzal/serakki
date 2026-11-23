// long-file: 285 lines; one Save settlement regression: a failed Save and a canonically deleted Item both keep the draft until Save or leave settles.
// @vitest-environment jsdom
import {
	changeInput,
	item,
	projectFn,
	render,
	setFixtureItem,
	state,
	U,
} from "./FormSession.test/fixture";
import { detectPlatform } from "@tanstack/react-hotkeys";
import { act } from "react";
import { describe, expect, it } from "vitest";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { IdentitySection } from "~studio/item-authoring/ui/IdentitySection";
import { ProductionSection } from "~studio/item-authoring/ui/ProductionSection";
import { useFormSession } from "~studio/item-authoring/ui/useFormSession";

describe("item section form session", () => {
	it("selects the exact Production recipe and freezes nested material creation until a failed Save settles", async () => {
		let session: ReturnType<typeof useFormSession> | undefined;
		const Probe = () => {
			session = useFormSession();
			return <ProductionSection />;
		};
		const configured = ItemSchema.parse({
			...item,
			production: {
				lines: [
					{
						uid: U.otherProduction,
						title: "Other recipe",
						input: [],
						outcome: {
							type: "sequence",
							outcome: [],
						},
						runtimeMs: 500,
					},
					{
						uid: U.production,
						title: "Original",
						input: [],
						outcome: {
							type: "roll",
							roll: [
								{
									chance: 100,
									outcome: [
										{
											type: "time",
											timeOfDayMs: 43_200_000,
										},
									],
								},
							],
						},
						runtimeMs: 100,
					},
				],
			},
		});
		setFixtureItem(configured);
		const { container, renderSection } = await render(<Probe />, false, undefined, {
			productionUid: U.production,
		});
		await renderSection(<Probe />, "production");
		const title = container.querySelector<HTMLInputElement>('input[name="production.title"]')!;
		expect(title.value).toBe("Original");
		await changeInput(title, "Changed before save");
		expect(session!.value.production?.lines[0]).toEqual(configured.production?.lines[0]);
		const open = container.querySelector<HTMLButtonElement>(
			'[data-action="open line inputs"]',
		)!;
		await act(async () => open.click());
		const panel = container.querySelector(
			'[data-ui="StudioCollectionPanel"][data-ui-title="Inputs"]',
		)!;
		expect(panel).not.toBeNull();
		const add = container.querySelector<HTMLButtonElement>(
			'[data-action="create collection entry"]',
		)!;
		let rejectSave!: (cause: Error) => void;
		const pending = new Promise<undefined>((_resolve, reject) => {
			rejectSave = reject;
		});
		state.saveItem.mockImplementation(() => pending);
		await act(async () => {
			add.dispatchEvent(
				new KeyboardEvent("keydown", {
					key: "s",
					code: "KeyS",
					bubbles: true,
					cancelable: true,
					metaKey: detectPlatform() === "mac",
					ctrlKey: detectPlatform() !== "mac",
				}),
			);
		});
		expect(state.saveItem).toHaveBeenCalledTimes(1);
		expect(container.querySelector("fieldset")?.disabled).toBe(true);
		const back = panel.querySelector<HTMLButtonElement>(
			'[data-action="return to production"]',
		)!;
		await act(async () => back.click());
		expect(panel.isConnected).toBe(true);
		expect(container.querySelector('input[name="production.title"]')).toBe(title);
		const entryPanel = container.querySelector(
			'[data-ui="StudioCollectionEntryPanel"][data-ui-title="Input"]',
		);
		await act(async () => {
			add.click();
			add.click();
		});
		expect(
			container.querySelector(
				'[data-ui="StudioCollectionEntryPanel"][data-ui-title="Input"]',
			),
		).toBe(entryPanel);
		expect(add.isConnected).toBe(true);
		expect(session!.value.production?.lines[1]?.input).toEqual([]);
		expect(state.saveItem.mock.lastCall![0].item?.production?.lines[1]?.input).toEqual([]);
		await act(async () => {
			rejectSave(new Error("Save failed"));
			await pending.catch(() => undefined);
		});
		expect(container.querySelector("fieldset")?.disabled).toBe(false);
		await act(async () => add.click());
		expect(session!.value.production?.lines[1]?.input).toEqual([
			expect.objectContaining({
				type: "materials",
			}),
		]);
		expect(panel.querySelectorAll('[data-ui="StudioCollectionPanelOption"]')).toHaveLength(1);
		await act(async () => {
			session!.updateFn((current) => ({
				...current,
				production: current.production && {
					...current.production,
					lines: current.production.lines.map((line, index) =>
						index === 1
							? {
									...line,
									input: line.input.map((input, inputIndex) =>
										inputIndex === 0 && input.type === "materials"
											? {
													...input,
													query: {
														...input.query,
														selector: {
															type: "item",
															itemUid: item.uid,
														},
													},
												}
											: input,
									),
								}
							: line,
					),
				},
			}));
		});
		const cachedInputCreate = panel.querySelector<HTMLButtonElement>(
			'[data-ui="StudioCollectionAdd"]',
		)!;
		const openOutcomes = container.querySelector<HTMLButtonElement>(
			'[data-action="open line outcomes"]',
		)!;
		await act(async () => {
			openOutcomes.click();
			cachedInputCreate.click();
		});
		const outcomesPanel = container.querySelector(
			'[data-ui="StudioFormDetailPanel"][data-ui-title="Outcomes"]',
		)!;
		expect(outcomesPanel.querySelector("fieldset")?.disabled).toBe(false);
		expect(panel.isConnected).toBe(false);
		expect(session!.value.production?.lines[1]?.input).toHaveLength(1);
		await act(async () => open.click());
		await act(async () =>
			container
				.querySelector<HTMLButtonElement>(
					'[data-ui="StudioCollectionPanel"][data-ui-title="Inputs"] [data-ui="StudioCollectionPanelOption"][data-ui-present="true"] button[data-action^="edit "]',
				)!
				.click(),
		);
		const rootCrumb = container.querySelector<HTMLButtonElement>(
			'[data-ui="StudioCollectionEntryPanel"][data-ui-title="Input"] [data-ui="StudioCollectionEntryFrame"] [data-action="return to production"]',
		)!;
		await act(async () => rootCrumb.click());
		expect(session!.value.production?.lines[1]?.title).toBe("Changed before save");
		expect(session!.value.production?.lines[1]?.input).toHaveLength(1);
		await act(async () =>
			container
				.querySelector<HTMLButtonElement>(
					'[data-ui="StudioCollectionPanel"][data-ui-title="Production"] [data-action="edit changed before save"]',
				)!
				.click(),
		);
		state.saveItem.mockResolvedValue(undefined);
		await act(async () =>
			container
				.querySelector<HTMLButtonElement>('[data-action="choose outcome plan"]')!
				.click(),
		);
		await act(async () =>
			document
				.querySelector<HTMLButtonElement>('[data-action="select outcome plan sequence"]')!
				.click(),
		);
		await act(async () => {
			await state.unsavedSession?.saveFn();
		});
		expect(state.saveItem).toHaveBeenCalledTimes(2);
		expect(state.saveItem.mock.lastCall![0].item?.production?.lines[1]?.input).toHaveLength(1);
		expect(state.saveItem.mock.lastCall![0].item?.production?.lines[1]?.outcome).toEqual({
			type: "sequence",
			outcome: [],
		});
	});

	it("preserves an edited item deleted by MCP until the leave decision, without saving it", async () => {
		const { container, renderSection } = await render(<IdentitySection />);
		const title = container.querySelector<HTMLInputElement>('input[name="title"]');
		if (title === null) throw new Error("Missing item title input.");
		await changeInput(title, "Unpublished water title");
		expect(state.unsavedSession?.isDirtyFn()).toBe(true);

		state.project = {
			...projectFn(),
			revision: 2,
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
		await renderSection(<IdentitySection />);

		expect(container.querySelector<HTMLInputElement>('input[name="title"]')?.value).toBe(
			"Unpublished water title",
		);
		expect(container.querySelector('[data-ui="StudioDraftUnavailable"]')).not.toBeNull();
		expect(container.querySelector('[data-ui="StudioItemNotFound"]')).toBeNull();
		const buttonFn = (label: string) =>
			[
				...container.querySelectorAll<HTMLButtonElement>("button"),
			].find((button) => button.textContent === label);
		expect(buttonFn("Save")?.disabled).toBe(true);
		expect(await state.unsavedSession?.isValidFn()).toBe(false);
		await act(async () => {
			expect(await state.unsavedSession?.saveFn()).toBe(false);
		});
		expect(state.saveItem).not.toHaveBeenCalled();

		state.requestLeave.mockResolvedValueOnce(false);
		await act(async () => {
			buttonFn("Discard")?.click();
			await Promise.resolve();
		});
		expect(state.navigate).not.toHaveBeenCalled();
		expect(container.querySelector<HTMLInputElement>('input[name="title"]')?.value).toBe(
			"Unpublished water title",
		);

		await act(async () => {
			buttonFn("Discard")?.click();
			await Promise.resolve();
		});
		expect(state.navigate).toHaveBeenCalledWith(
			expect.objectContaining({
				to: "/studio/$projectId/items/$itemUid/detail/$sectionId",
			}),
		);
		expect(container.querySelector('[data-ui="StudioItemNotFound"]')).not.toBeNull();
		expect(state.saveItem).not.toHaveBeenCalled();
	});
});
