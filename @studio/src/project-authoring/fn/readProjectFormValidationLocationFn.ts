import { match, P } from "ts-pattern";
import { type ProjectFormSchema } from "~studio/project-authoring/schema/ProjectFormSchema";

const ProjectFormPathLabelBySegment = {
	defaultSpaceSize: "Default Space size",
	height: "Height",
	hero: "Hero image",
	start: "Initial layout",
	title: "Title",
	introduction: "Introduction",
	width: "Width",
} as const satisfies Partial<Record<string, string>>;

/** Names the Project form location of one validation issue path for the form's error summary. */
export const readProjectFormValidationLocationFn = (
	path: ReadonlyArray<PropertyKey>,
	values: ProjectFormSchema.Type,
) => {
	const [head, second, third] = path;
	return match({
		head,
		second,
		third,
	})
		.with(
			{
				head: "start",
				second: "initialSpaceUids",
				third: P.select(P.number),
			},
			(third) => {
				const entry = values.start.initialSpaceUids[third];
				return entry === undefined
					? "Board"
					: (values.spaces.find(({ uid }) => uid === entry)?.title ?? entry);
			},
		)
		.with(
			{
				head: "spaces",
				second: P.select(P.number),
			},
			(second) => values.spaces[second]?.title ?? "Spaces",
		)
		.otherwise(() => {
			const labels = path.flatMap((segment) => {
				if (typeof segment !== "string") return [];
				const label: unknown = Reflect.get(ProjectFormPathLabelBySegment, segment);
				return typeof label !== "string"
					? []
					: [
							label,
						];
			});
			return labels.length === 0 ? "Project" : labels.join(" → ");
		});
};
