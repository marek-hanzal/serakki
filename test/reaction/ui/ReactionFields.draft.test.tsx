// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { LineAuthoringContext } from "~/production-authoring/ui/LineAuthoringContext";
import { ReactionFields } from "~/reaction/ui/ReactionFields";

vi.mock("~/condition/ui/ConditionControl", () => ({
	ConditionControl: ({
		label,
		onChangeFn,
	}: {
		label: string;
		onChangeFn: (value: string) => void;
	}) => (
		<button
			data-action={`set ${label}`}
			onClick={() => onChangeFn("gate:replacement")}
		/>
	),
}));
vi.mock("~/production-authoring/ui/OutcomeControl", () => ({
	OutcomeControl: ({
		onChangeFn,
	}: {
		onChangeFn: (plan: ProductionDraft.OutcomeTable | undefined) => void;
	}) => (
		<>
			<button
				data-action="clear outcomes"
				onClick={() => onChangeFn(undefined)}
			/>
			<button
				data-action="choose rolls"
				onClick={() =>
					onChangeFn({
						type: "roll",
						roll: [
							{
								chance: 0.5,
								outcome: [
									{
										type: "remove",
									},
								],
							},
						],
					})
				}
			/>
			<button
				data-action="choose direct outcomes"
				onClick={() =>
					onChangeFn({
						type: "sequence",
						outcome: [
							{
								type: "remove",
							},
						],
					})
				}
			/>
		</>
	),
}));

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("retains the Reaction gate and identity when its Outcome plan is cleared or changed", async () => {
	const header = {
		uid: "reaction",
		title: "Response",
		conditionUid: "trigger",
	};
	let current: ProductionDraft.Reaction = {
		...header,
		type: "sequence",
		available: "gate:original",
		outcome: [
			{
				type: "remove",
			},
		],
	};
	const Fixture = () => {
		const [value, setValueFn] = useState(current);
		current = value;
		return (
			<LineAuthoringContext
				value={{
					definitions: {
						uid: "owner",
						conditions: [],
					},
					values: value,
					validationIssues: [],
					submissionAttempts: 0,
					selection: {},
				}}
			>
				<ReactionFields
					value={value}
					validationIssues={[]}
					onChangeFn={setValueFn}
				/>
			</LineAuthoringContext>
		);
	};
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	const clickFn = async (action: string) => {
		const button = host.querySelector<HTMLButtonElement>(`[data-action="${action}"]`);
		if (button === null) throw new Error(`Missing ${action}.`);
		await act(async () => button.click());
	};
	try {
		await act(async () => root.render(<Fixture />));
		await clickFn("clear outcomes");
		expect(current).toEqual({
			...header,
			available: "gate:original",
		});
		await clickFn("choose rolls");
		expect(current).toEqual({
			...header,
			type: "roll",
			available: "gate:original",
			roll: [
				{
					chance: 0.5,
					outcome: [
						{
							type: "remove",
						},
					],
				},
			],
		});
		await clickFn("set Available");
		expect(current.available).toBe("gate:replacement");
		await clickFn("choose direct outcomes");
		expect(current).toEqual({
			...header,
			type: "sequence",
			available: "gate:replacement",
			outcome: [
				{
					type: "remove",
				},
			],
		});
	} finally {
		await act(async () => root.unmount());
		host.remove();
	}
});
