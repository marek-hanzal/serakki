import { expect, it } from "vitest";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { createLineFn } from "~/production-authoring/fn/createLineFn";

it("binds new Lines to authored constant truth without trusting titles or creating missing definitions", () => {
	const catalog: Pick<GameConfig, "conditions" | "ruleSets"> = {
		ruleSets: [
			{
				uid: "inverted",
				title: "Shared fact",
				rules: [
					{
						type: "constant",
						value: true,
						not: true,
					},
				],
			},
		],
		conditions: [
			{
				uid: "false-condition",
				title: "Always",
				ruleSets: [
					{
						ruleSetUid: "inverted",
						not: false,
					},
				],
			},
			{
				uid: "true-condition",
				title: "Never",
				ruleSets: [
					{
						ruleSetUid: "inverted",
						not: true,
					},
				],
			},
		],
	};
	const line = createLineFn([], "Cook", "", "cook", catalog);
	expect(line).toMatchObject({
		enable: "true-condition",
		disable: "false-condition",
		show: "true-condition",
		hide: "false-condition",
	});

	const empty: Pick<GameConfig, "conditions" | "ruleSets"> = {
		conditions: [],
		ruleSets: [],
	};
	expect(createLineFn([], "Cook", "", "cook", empty)).toMatchObject({
		enable: "",
		disable: "",
		show: "",
		hide: "",
	});
	expect(empty).toEqual({
		conditions: [],
		ruleSets: [],
	});
});
