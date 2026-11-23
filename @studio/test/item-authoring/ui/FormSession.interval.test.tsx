// @vitest-environment jsdom
import { changeInput, item, render, setFixtureItem, state, U } from "./FormSession.test/fixture";
import { act } from "react";
import { expect, it } from "vitest";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { IntervalCollectionControl } from "~studio/production-authoring/ui/IntervalCollectionControl";
import { useFormSession } from "~studio/item-authoring/ui/useFormSession";

it("replaces an Interval Self Order with an Atmosphere and saves only a valid duration without losing its clock", async () => {
	let session: ReturnType<typeof useFormSession> | undefined;
	const Probe = () => {
		const authoring = useFormSession();
		session = authoring;
		return (
			<IntervalCollectionControl
				value={authoring.value.interval}
				onChangeFn={(interval) =>
					authoring.editFn({
						interval,
					})
				}
			/>
		);
	};
	const configured = ItemSchema.parse({
		...item,
		production: {
			lines: [
				{
					uid: U.grow,
					title: "Grow",
					input: [],
					outcome: {
						type: "sequence",
						outcome: [],
					},
					runtimeMs: 1000,
				},
			],
		},
		interval: [
			{
				uid: U.growth,
				intervalMs: 3000,
				type: "sequence",
				outcome: [
					{
						type: "order",
						target: {
							type: "self",
						},
						productionUid: U.grow,
					},
				],
			},
		],
	});
	setFixtureItem(configured);
	const { container, renderSection } = await render(<Probe />);
	await renderSection(<Probe />, "interval");
	await act(async () =>
		container.querySelector<HTMLButtonElement>('[data-action="edit every 3 s"]')!.click(),
	);
	await act(async () =>
		container.querySelector<HTMLButtonElement>('[data-action="open line outcomes"]')!.click(),
	);
	await act(async () =>
		container
			.querySelector<HTMLButtonElement>(
				'[data-ui="StudioCollectionPanel"][data-ui-title="Outcomes"] [data-action^="edit "]',
			)!
			.click(),
	);
	const fields = container.querySelector('[data-ui="OrderOutcomeFields"]');
	expect(fields?.textContent).toContain("Self uses Water");
	expect(fields?.querySelector<HTMLInputElement>("input")?.value).toContain("Grow");
	await act(async () =>
		container.querySelector<HTMLButtonElement>('[data-action="clear line outcomes"]')!.click(),
	);
	expect(session!.value.interval?.[0]).toEqual({
		uid: U.growth,
		intervalMs: 3000,
		available: undefined,
	});
	const clickFn = async (selector: string) => {
		const button = document.querySelector<HTMLButtonElement>(selector);
		if (button === null) throw new Error(`Missing ${selector}.`);
		await act(async () => button.click());
	};
	await clickFn('[data-action="choose outcome plan"]');
	await clickFn('[data-action="select outcome plan sequence"]');
	expect(session?.value.interval?.[0]).toMatchObject({
		type: "sequence",
		outcome: [],
	});
	await clickFn('[data-action="open line outcomes"]');
	console.log("PROBE", [...container.querySelectorAll('[data-action="open collection add options"], [data-action="create collection entry"]')].map((e) => e.closest("[data-ui-title]")?.getAttribute("data-ui-title") + ":" + e.closest("[data-ui]")?.getAttribute("data-ui")).join(" | "));
	await clickFn(
		'[data-ui="StudioCollectionPanel"][data-ui-title="Outcomes"] [data-action="open collection add options"]',
	);
	await clickFn('[data-ui="StudioAddChoiceOption"][data-ui-id="atmosphere"]');
	const duration = container.querySelector<HTMLInputElement>(
		'[data-ui="AtmosphereOutcomeDuration"]',
	);
	if (duration === null) throw new Error("Missing Atmosphere duration.");
	await changeInput(duration, "25:00");
	await act(async () => {
		await state.unsavedSession?.saveFn();
	});
	expect(state.saveItem).not.toHaveBeenCalled();
	expect(duration.dataset.uiInvalid).toBe("true");
	await changeInput(duration, "24:00");
	await act(async () => {
		await state.unsavedSession?.saveFn();
	});
	expect(state.saveItem).toHaveBeenCalledOnce();
	expect(state.saveItem.mock.lastCall?.[0].item?.interval?.[0]).toMatchObject({
		uid: U.growth,
		intervalMs: 3000,
		type: "sequence",
		outcome: [
			{
				type: "atmosphere",
				atmosphereUid: U.atmosphere,
				durationMs: 86_400_000,
			},
		],
	});
	await renderSection(<Probe />, "interval");
	// The accepted Save keeps the open Outcome editor on the saved value.
	const savedDuration = container.querySelector<HTMLInputElement>(
		'[data-ui="StudioCollectionEntryFrame"] [data-ui="AtmosphereOutcomeDuration"]',
	);
	if (savedDuration === null) throw new Error("Missing saved Atmosphere duration.");
	expect(savedDuration.value).toBe("24:00");
	await changeInput(savedDuration, "00:00");
	await act(async () => {
		await state.unsavedSession?.saveFn();
	});
	expect(state.saveItem).toHaveBeenCalledTimes(2);
	expect(state.saveItem.mock.lastCall?.[0].item?.interval?.[0]).toMatchObject({
		uid: U.growth,
		intervalMs: 3000,
		outcome: [
			{
				type: "atmosphere",
				atmosphereUid: U.atmosphere,
				durationMs: 0,
			},
		],
	});
});
