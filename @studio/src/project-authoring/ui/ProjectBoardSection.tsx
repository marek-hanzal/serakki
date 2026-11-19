import { BoardGrid } from "~studio/board-authoring/ui/BoardGrid";
import { useProjectBoardController } from "~studio/project-authoring/ui/useProjectBoardController";
import { SpaceSelector } from "~studio/space-authoring/ui/SpaceSelector";
import { StudioChoiceControl } from "~studio/studio-control/ui/StudioChoiceControl";
import { Power, PowerOff } from "lucide-react";
interface ProjectBoardSectionProps extends useProjectBoardController.Props {}
export const ProjectBoardSection = (props: ProjectBoardSectionProps) => {
	const {
		selectedSpace,
		space,
		spaces,
		initialized,
		currentSpaceUid,
		error,
		selectSpaceFn,
		setInitializedFn,
		setCurrentSpaceFn,
		changeCellsFn,
		paintMaskFn,
		sourceRevision,
	} = useProjectBoardController(props);
	return (
		<div
			className="grid gap-6"
			data-ui="ProjectBoardSection"
		>
			<SpaceSelector
				label="Starting Space"
				spaces={spaces}
				value={currentSpaceUid}
				error={error}
				onChangeFn={setCurrentSpaceFn}
			/>
			<div className="grid grid-cols-2 items-start gap-4">
				<SpaceSelector
					spaces={spaces}
					value={selectedSpace}
					onChangeFn={selectSpaceFn}
				/>
				<StudioChoiceControl
					label="Initialize at startup"
					description="These global instances begin simulating when the game starts. Inventory instances are created by their owning Item's first interaction."
					value={initialized ? "yes" : "no"}
					options={[
						{
							value: "yes",
							label: "Yes",
							icon: Power,
							description: "Create this global Space when the game starts.",
						},
						{
							value: "no",
							label: "No",
							icon: PowerOff,
							description: "Leave this global Space out of startup initialization.",
						},
					]}
					onChangeFn={(value) => setInitializedFn(value === "yes")}
				/>
			</div>
			{space === undefined ? null : (
				<BoardGrid
					key={space.uid}
					cells={space.board}
					height={space.height}
					width={space.width}
					mask={space.mask}
					sourceRevision={sourceRevision}
					mode="edit"
					onCellsChangeFn={changeCellsFn}
					onMaskPaintFn={paintMaskFn}
				/>
			)}
		</div>
	);
};
