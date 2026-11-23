// @vitest-environment jsdom
import { item, render, setFixtureItem, U } from "./FormSession.test/fixture";
import { act } from "react";
import { expect, it } from "vitest";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { ProductionSection } from "~studio/item-authoring/ui/ProductionSection";

const sequence = {
	type: "sequence",
	outcome: [
		{
			type: "time",
			timeOfDayMs: 0,
		},
		{
			type: "time",
			timeOfDayMs: 1000,
		},
		{
			type: "time",
			timeOfDayMs: 2000,
		},
	],
};

it("narrows a deep-linked Outcome selection to its own Production Line", async () => {
	setFixtureItem(
		ItemSchema.parse({
			...item,
			production: {
				lines: [
					{
						uid: U.production,
						title: "Linked",
						input: [],
						outcome: sequence,
						runtimeMs: 100,
					},
					{
						uid: U.otherProduction,
						title: "Other",
						input: [],
						outcome: sequence,
						runtimeMs: 100,
					},
				],
			},
		}),
	);
	const { container, renderSection } = await render(<ProductionSection />, false, undefined, {
		productionUid: U.production,
		outcomeIndex: 2,
	});
	await renderSection(<ProductionSection />, "production");
	const outcomes = '[data-ui="StudioCollectionPanel"][data-ui-title="Outcomes"]';
	expect(document.querySelector(outcomes)).not.toBeNull();
	await act(async () =>
		container.querySelector<HTMLButtonElement>('[data-action="edit other"]')!.click(),
	);
	expect(container.querySelector<HTMLInputElement>('input[name="production.title"]')?.value).toBe(
		"Other",
	);
	// The deep link names the Linked Line only; Other neither opens its Outcomes nor selects one.
	expect(document.querySelector(outcomes)).toBeNull();
});
