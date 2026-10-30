import { BoardGrid } from "~/board-authoring/ui/BoardGrid";
import { useProjectBoardController } from "~/project-authoring/ui/useProjectBoardController";
import { SpaceSelector } from "~/space-authoring/ui/SpaceSelector";
import { StudioChoiceControl } from "~/studio-control/ui/StudioChoiceControl";
import { isSpaceCellFn } from "~/space/fn/isSpaceCellFn";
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
						},
						{
							value: "no",
							label: "No",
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
					invalidCells={space.board.filter(
						(position) =>
							!isSpaceCellFn({
								geometry: space,
								position,
							}),
					)}
					sourceRevision={sourceRevision}
					mode="edit"
					onCellsChangeFn={changeCellsFn}
					onMaskPaintFn={paintMaskFn}
				/>
			)}
		</div>
	);
};
