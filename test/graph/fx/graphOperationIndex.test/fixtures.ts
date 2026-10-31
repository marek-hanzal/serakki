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
				trigger: "clock-interval",
				weight: 15,
				show: "condition:never",
				runtimeMs: 1000,
			}),
		),
		LineSchema.parse(
			lineFn("b", {
				title: "Digest",
				trigger: "clock-interval",
				weight: 16,
				show: "condition:never",
				runtimeMs: 2000,
				outcome: outputFn("B"),
			}),
		),
		LineSchema.parse(
			lineFn("c", {
				title: "Plague Exposure",
				enable: "condition:never",
				runtimeMs: 3000,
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
	requireConfigItem(project.config, "A").interval = IntervalSchema.parse({
		intervalMs: 1000,
	});
	requireConfigItem(project.config, "A").lifetime = {
		durationMs: 5000,
		enable: false,
		rules: [],
	};
	requireConfigItem(project.config, "A").merge![0].action = "spend";
	return project;
};
