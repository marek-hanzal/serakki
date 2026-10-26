import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import {
	createRootSource,
	createSimpleItem,
	createLine,
} from "~test/game-config-validation/support/gameValidationTestSource";

export const createConfigFn = () =>
	GameConfigSchema.parse({
		...createRootSource().value,
		meta: {
			id: "pack",
			title: "Shared",
			introduction: "# Welcome\n\nExact **Markdown**.\n",
			board: {
				width: 3,
				height: 3,
			},
		},
		items: {
			first: {
				...createSimpleItem("first"),
				title: "Shared",
				lines: [
					{
						...createLine({
							uid: "line:first",
						}),
						title: "Shared",
						rules: [
							{
								type: "enable",
								hint: "Find water",
								when: [
									{
										type: "exists",
										query: {
											distance: "far",
											selector: {
												type: "item",
												itemUid: "first",
											},
										},
									},
								],
							},
							{
								type: "disable",
								hint: "Find water",
								when: [
									{
										type: "exists",
										query: {
											distance: "far",
											selector: {
												type: "item",
												itemUid: "second",
											},
										},
									},
								],
							},
							{
								type: "enable",
								hint: "Find a tool",
								when: [
									{
										type: "exists",
										query: {
											distance: "far",
											selector: {
												type: "item",
												itemUid: "second",
											},
										},
									},
								],
							},
						],
					},
					createLine({
						uid: "line:second",
					}),
				],
			},
			second: {
				...createSimpleItem("second"),
				title: "Shared",
			},
		},
	});
