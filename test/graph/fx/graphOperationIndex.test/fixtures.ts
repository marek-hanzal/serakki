import { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";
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

	requireConfigItem(project.config, "A").production = {
		maxQueueSize: 1,
		lines: [
			ProductionLineSchema.parse({
				uid: "production:a",
				title: "Digest Food",
				input: [],
				runtimeMs: 1000,
			}),
			ProductionLineSchema.parse({
				...LineSchema.parse(
					lineFn("b", {
						title: "Digest",

						outcome: outputFn("B"),
					}),
				),
				uid: "production:b",
				available: "condition:daytime",
				runtimeMs: 2000,
				visible: "condition:nighttime",
			}),
			ProductionLineSchema.parse({
				...LineSchema.parse(
					lineFn("c", {
						title: "Plague Exposure",

						input: [
							{
								type: "materials",
								query: queryFn("B"),
								quantity: 1,
							},
						],
					}),
				),
				uid: "production:c",
				available: "condition:nighttime",
				runtimeMs: 3000,
			}),
		],
	};

	requireConfigItem(project.config, "A").interval = [
		IntervalSchema.parse({
			uid: "interval",
			intervalMs: 1000,
			...(lineFn("a", {
				title: "Digest Food",
			}).outcome ?? {
				type: "sequence",
				outcome: [],
			}),
		}),
	];
	requireConfigItem(project.config, "A").interval = [
		...(requireConfigItem(project.config, "A").interval ?? []).filter(
			(timer) => timer.uid !== "phase",
		),
		{
			uid: "phase",
			intervalMs: 5000,
			type: "sequence",
			outcome: [],
		},
	];
	return project;
};
