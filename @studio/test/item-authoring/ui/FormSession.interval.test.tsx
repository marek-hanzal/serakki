// @vitest-environment jsdom
import { changeInput, item, render, setFixtureItem, state, U } from "./FormSession.test/fixture";
import { act } from "react";
import { expect, it } from "vitest";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { TimerActionControl } from "~studio/production-authoring/ui/TimerActionControl";
import { useFormSession } from "~studio/item-authoring/ui/useFormSession";

it("replaces an Interval Self Order with an Atmosphere and saves only a valid duration without losing its clock", async () => {
	let session: ReturnType<typeof useFormSession> | undefined;
	const Probe = () => {
		const authoring = useFormSession();
		session = authoring;
		return (
			<authoring.form.Subscribe selector={(state) => state.values.interval?.[0]}>
				{(timer) =>
					timer === undefined ? null : (
						<TimerActionControl
							value={timer}
							onChangeFn={(value) =>
								authoring.form.setFieldValue("interval", [
									value,
								])
							}
						/>
					)
				}
			</authoring.form.Subscribe>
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
	state.saveItem.mockImplementation(async ({ item: saved }) => {
		state.persisted = saved;
		setFixtureItem(saved);
		return saved;
	});
	state.persisted = configured;
	setFixtureItem(configured);
	const { container, renderSection } = await render(<Probe />);
	await renderSection(<Probe />, "interval");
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
	expect(session!.form.state.values.interval?.[0]).toEqual({
		uid: U.growth,
		intervalMs: 3000,
		available: undefined,
	});
	expect(
		container.querySelector('[data-ui="StudioAddChoiceOption"][data-ui-id="roll"]'),
	).not.toBeNull();
	const clickFn = async (selector: string) => {
		const button = document.querySelector<HTMLButtonElement>(selector);
		if (button === null) throw new Error(`Missing ${selector}.`);
		await act(async () => button.click());
	};
	await clickFn('[data-ui="StudioAddChoiceOption"][data-ui-id="sequence"]');
	expect(session?.form.state.values.interval?.[0]).toMatchObject({
		type: "sequence",
		outcome: [],
	});
	await clickFn(
		'[data-action="open collection add options"], [data-action="create collection entry"]',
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
	expect(state.saveItem.mock.lastCall?.[0].item.interval?.[0]).toMatchObject({
		uid: U.growth,
		intervalMs: 3000,
		type: "sequence",
		outcome: [
			{
				type: "atmosphere",
				atmosphereUid: U.atmosphere,
				duration: 1440,
			},
		],
	});
	await renderSection(<Probe />, "interval");
	await clickFn('[data-action="open line outcomes"]');
	await clickFn('[data-ui-title="Outcomes"] [data-action^="edit outcome"]');
	const savedDuration = container.querySelector<HTMLInputElement>(
		'[data-ui="AtmosphereOutcomeDuration"]',
	);
	if (savedDuration === null) throw new Error("Missing saved Atmosphere duration.");
	expect(savedDuration.value).toBe("24:00");
	await changeInput(savedDuration, "00:00");
	await act(async () => {
		await state.unsavedSession?.saveFn();
	});
	expect(state.saveItem).toHaveBeenCalledTimes(2);
	expect(state.saveItem.mock.lastCall?.[0].item.interval?.[0]).toMatchObject({
		uid: U.growth,
		intervalMs: 3000,
		outcome: [
			{
				type: "atmosphere",
				atmosphereUid: U.atmosphere,
				duration: 0,
			},
		],
	});
});
