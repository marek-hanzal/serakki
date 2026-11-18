import { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";
import { requireConfigItem } from "~test/game-config/support/requireConfigItem";
import { IntervalSchema } from "~/item-schedule/schema/IntervalSchema";
import { projectFn } from "../createProjectGraphFx.test/fixtures";
import { lineFn, outputFn, queryFn } from "../../fn/compileGraphFactsFn.test/fixtures";

export const searchProjectFn = () => {
	const project = projectFn([
		[
			101,
			102,
		],
	]);
	requireConfigItem(project.config, 101).title = "A";
	requireConfigItem(project.config, 102).title = "B";
	requireConfigItem(project.config, 101).title = "Beagle Puppy";
	requireConfigItem(project.config, 102).title = "Bio-Waste";

	requireConfigItem(project.config, 101).production = {
		lines: [
			ProductionLineSchema.parse({
				uid: 651,
				title: "Digest Food",
				input: [],
				outcome: {
					type: "sequence",
					outcome: [],
				},
				runtimeMs: 1000,
			}),
			ProductionLineSchema.parse({
				...ProductionLineSchema.parse(
					lineFn(652, {
						description: "b",
						title: "Digest",

						outcome: outputFn(102),
					}),
				),
				uid: 652,
				runWhile: 3001,
				runtimeMs: 2000,
				visible: 3002,
			}),
			ProductionLineSchema.parse({
				...ProductionLineSchema.parse(
					lineFn(653, {
						description: "c",
						title: "Plague Exposure",

						input: [
							{
								type: "materials",
								query: queryFn(102),
								quantity: 1,
							},
						],
					}),
				),
				uid: 653,
				runWhile: 3002,
				runtimeMs: 3000,
			}),
		],
	};

	requireConfigItem(project.config, 101).interval = [
		IntervalSchema.parse({
			uid: 801,
			intervalMs: 1000,
			...(lineFn(651, {
				description: "a",
				title: "Digest Food",
			}).outcome ?? {
				type: "sequence",
				outcome: [],
			}),
		}),
	];
	requireConfigItem(project.config, 101).interval = [
		...(requireConfigItem(project.config, 101).interval ?? []).filter(
			(timer) => timer.uid !== 802,
		),
		{
			uid: 802,
			intervalMs: 5000,
			type: "sequence",
			outcome: [],
		},
	];
	return project;
};
