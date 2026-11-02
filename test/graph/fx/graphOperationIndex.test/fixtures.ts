import { constantProductionConditions } from "~test/condition/support/constantConditions";
import { ProductionSchema } from "~/production/schema/ProductionSchema";
import { requireConfigItem } from "~test/game-config/support/requireConfigItem";
import { LineSchema } from "~/production-line/schema/LineSchema";
import { IntervalSchema } from "~/item-schedule/schema/IntervalSchema";
import { projectFn } from "../createProjectGraphFx.test/fixtures";
import { lineFn, outputFn, queryFn } from "../../fn/compileGraphFactsFn.test/fixtures";

export const searchProjectFn = () => {
	const project = projectFn([
		[
			"A",
			"B",
		],
	]);
	requireConfigItem(project.config, "A").title = "Beagle Puppy";
	requireConfigItem(project.config, "B").title = "Bio-Waste";
	requireConfigItem(project.config, "A").lines = [
		LineSchema.parse(
			lineFn("a", {
				title: "Digest Food",
			}),
		),
		LineSchema.parse(
			lineFn("b", {
				title: "Digest",

				outcome: outputFn("B"),
			}),
		),
		LineSchema.parse(
			lineFn("c", {
				title: "Plague Exposure",
				enable: "condition:never",

				input: [
					{
						type: "materials",
						query: queryFn("B"),
						mode: "reserve",
						quantity: {
							min: 1,
							max: 2,
						},
					},
				],
			}),
		),
	];
	requireConfigItem(project.config, "A").production = {
		maxQueueSize: 1,
		lines: [
			ProductionSchema.parse({
				...constantProductionConditions,
				uid: "production:b",
				lineUid: "b",
				runtimeMs: 2000,
				show: "condition:never",
			}),
			ProductionSchema.parse({
				...constantProductionConditions,
				uid: "production:c",
				lineUid: "c",
				runtimeMs: 3000,
			}),
		],
	};

	requireConfigItem(project.config, "A").interval = IntervalSchema.parse({
		intervalMs: 1000,
		lines: [
			{
				lineUid: "a",
				weight: 15,
			},
		],
	});
	requireConfigItem(project.config, "A").lifetime = {
		durationMs: 5000,
		lines: [],
	};
	requireConfigItem(project.config, "A").interactions![0].first = "target";
	return project;
};
