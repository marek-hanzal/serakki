// @vitest-environment jsdom
import { StudioTestUids as U } from "~test/project-authoring/support/studioTestPayload";
import { mountProjectRouteFn } from "./harness";
import { act } from "react";
import { ProjectFormContext } from "~studio/project-authoring/ui/ProjectFormContext";
import { useProjectFormController } from "~studio/project-authoring/ui/useProjectFormController";
import { useProjectBoardController } from "~studio/project-authoring/ui/useProjectBoardController";
import { ProjectSections } from "~studio/project-authoring/constant/ProjectSections";
import type { ProjectSectionId } from "~studio/project-authoring/type/ProjectSectionId";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
export const mountProjectFormFn = async () => {
	let controller: useProjectFormController.Output | undefined;
	let board: useProjectBoardController.Output | undefined;
	const BoardProbe = () => {
		board = useProjectBoardController({
			initialSpace: U.initial,
		});
		return null;
	};
	const Probe = ({ sectionId }: { readonly sectionId: ProjectSectionId }) => {
		controller = useProjectFormController({
			sectionId,
		});
		return (
			<ProjectFormContext value={controller}>
				<BoardProbe />
			</ProjectFormContext>
		);
	};
	const f = await mountProjectRouteFn({
		formViewFn: (_projectId, sectionId) => (
			<Probe
				sectionId={ProjectSections.find(({ id }) => id === sectionId)?.id ?? "general"}
			/>
		),
	});
	await act(async () =>
		f.router.navigate({
			href: "/studio/project-one/project/form/introduction",
		}),
	);
	const readFn = () => {
		if (controller === undefined || board === undefined)
			throw new Error("Missing Project form.");
		return {
			controller,
			board,
		};
	};
	return {
		...f,
		readFn,
	};
};
