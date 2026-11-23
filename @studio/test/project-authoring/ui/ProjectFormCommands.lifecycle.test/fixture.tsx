// @vitest-environment jsdom
import { StudioTestUids as U } from "~test/project-authoring/support/studioTestPayload";
import { mountIdentityRenameFn } from "../useProjectIdentityRenameController.test/fixture";
import { act, useState } from "react";
import { ProjectFormContext } from "~studio/project-authoring/ui/ProjectFormContext";
import { useProjectFormController } from "~studio/project-authoring/ui/useProjectFormController";
import { useProjectFormNavigation } from "~studio/project-authoring/ui/useProjectFormNavigation";
import { useProjectBoardController } from "~studio/project-authoring/ui/useProjectBoardController";
import { ProjectSections } from "~studio/project-authoring/constant/ProjectSections";
import type { ProjectSectionId } from "~studio/project-authoring/type/ProjectSectionId";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
export const mountProjectFormFn = async () => {
	let controller: useProjectFormController.Output | undefined;
	let navigation: useProjectFormNavigation.Output | undefined;
	let board: useProjectBoardController.Output | undefined;
	let setBoardSpaceFn: ((space: number) => void) | undefined;
	const BoardProbe = ({ space }: { readonly space: number }) => {
		board = useProjectBoardController({
			initialSpace: space,
		});
		return null;
	};
	const BoardHost = () => {
		const [space, changeSpaceFn] = useState<number>(U.initial);
		setBoardSpaceFn = changeSpaceFn;
		return (
			<BoardProbe
				key={space}
				space={space}
			/>
		);
	};
	const Probe = ({
		projectId,
		sectionId,
	}: {
		readonly projectId: string;
		readonly sectionId: ProjectSectionId;
	}) => {
		navigation = useProjectFormNavigation({
			projectId,
			sectionId,
		});
		controller = useProjectFormController({
			canActFn: navigation.canActFn,
			onInvalidDestinationFn: navigation.onInvalidDestinationFn,
			onSavedFn: navigation.onSavedFn,
		});
		return (
			<ProjectFormContext value={controller}>
				<BoardHost />
			</ProjectFormContext>
		);
	};
	const f = await mountIdentityRenameFn("success", {
		formViewFn: (projectId, sectionId) => (
			<Probe
				projectId={projectId}
				sectionId={ProjectSections.find(({ id }) => id === sectionId)?.id ?? "general"}
			/>
		),
	});
	f.releaseRouteFn();
	f.releaseCommitFn();
	await act(async () =>
		f.router.navigate({
			href: "/studio/project-one/project/form/introduction",
		}),
	);
	const readFn = () => {
		if (controller === undefined || navigation === undefined || board === undefined)
			throw new Error("Missing Project form.");
		return {
			controller,
			navigation,
			board,
		};
	};
	return {
		...f,
		readFn,
		remountBoardFn: async (space: number) => {
			if (setBoardSpaceFn === undefined) throw new Error("Board not mounted.");
			await act(async () => setBoardSpaceFn?.(space));
		},
	};
};
