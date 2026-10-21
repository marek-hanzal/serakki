import { useCallback } from "react";
import { match, P } from "ts-pattern";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import type { TemplateSchema } from "~/board-template/schema/TemplateSchema";
import type { SpaceDestinationSchema } from "~/space/schema/SpaceDestinationSchema";

export namespace useSpaceDestinationController {
	export interface Props {
		readonly value: SpaceDestinationSchema.Type;
		readonly onChangeFn: (space: SpaceDestinationSchema.Type) => void;
	}

	export interface Output {
		readonly kind: "exact" | "previous" | "inventory";
		readonly templates: readonly TemplateSchema.Type[];
		readonly changeKindFn: (kind: string) => void;
		readonly changeTemplateFn: (templateUid: string) => void;
	}
}

/** Projects the caller's destination; only an explicit kind change chooses a default template. */
export const useSpaceDestinationController = ({
	value,
	onChangeFn,
}: useSpaceDestinationController.Props): useSpaceDestinationController.Output => {
	const project = useStudioProject();
	const templates = project.config.templates ?? [];
	const kind = match(value)
		.with(P.number, () => "exact" as const)
		.with("previous", () => "previous" as const)
		.with(
			{
				type: "inventory",
			},
			() => "inventory" as const,
		)
		.exhaustive();
	const changeKindFn = (nextKind: string) => {
		if (nextKind === "previous") {
			onChangeFn("previous");
			return;
		}
		if (nextKind === "inventory") {
			onChangeFn({
				type: "inventory",
				templateUid:
					typeof value === "object" ? value.templateUid : (templates[0]?.uid ?? ""),
			});
			return;
		}
		onChangeFn(typeof value === "number" ? value : 0);
	};
	const changeTemplateFn = useCallback(
		(templateUid: string) =>
			onChangeFn({
				type: "inventory",
				templateUid,
			}),
		[
			onChangeFn,
		],
	);
	return {
		kind,
		templates,
		changeKindFn,
		changeTemplateFn,
	};
};
