import { useCallback, useState } from "react";
import type { TemplateSchema } from "~/board-template/schema/TemplateSchema";
import type { StudioSearchOption } from "~/studio-control/type/StudioSearchOption";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { useTranslator } from "~/translation/ui/useTranslator";

export namespace useProjectBoardDetailController {
	export interface Props {
		readonly project: ProjectPayloadSchema.Type;
		readonly initialSpace?: number;
	}
	export interface Output {
		readonly selectedSpace: number;
		readonly options: readonly StudioSearchOption[];
		readonly template: TemplateSchema.Type | undefined;
		readonly width: number;
		readonly height: number;
		readonly selectSpaceFn: (space: string) => void;
	}
}

/** Retains Space intent while the current project directly supplies its available Board preview. */
export const useProjectBoardDetailController = ({
	project,
	initialSpace,
}: useProjectBoardDetailController.Props): useProjectBoardDetailController.Output => {
	const translator = useTranslator();
	const spaces = [
		...new Set([
			project.config.start.currentSpace,
			...project.config.start.spaces.map((entry) => entry.space),
		]),
	].sort((a, b) => a - b);
	const [requestedSpace, setRequestedSpaceFn] = useState(
		initialSpace ?? project.config.start.currentSpace,
	);
	const selectedSpace = spaces.includes(requestedSpace) ? requestedSpace : spaces[0]!;
	const uid = project.config.start.spaces.find(
		(entry) => entry.space === selectedSpace,
	)?.templateUid;
	const template = project.config.templates?.find((entry) => entry.uid === uid);
	const size = template ?? project.config.meta.board;
	const selectSpaceFn = useCallback((space: string) => setRequestedSpaceFn(Number(space)), []);
	return {
		selectedSpace,
		options: spaces.map((space) => ({
			id: String(space),
			label: `${translator.textFn("Space")} · ${space}`,
			terms: [
				String(space),
			],
		})),
		template,
		width: size.width,
		height: size.height,
		selectSpaceFn,
	};
};
