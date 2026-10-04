import type { ReactNode } from "react";

export namespace SceneEdges {
	export interface Props {
		readonly leftIllustration: ReactNode;
		readonly rightIllustration: ReactNode;
	}
}

/** The changing crop and building retain their local visit and paper layering boundaries. */
export function SceneEdges({ leftIllustration, rightIllustration }: SceneEdges.Props) {
	return (
		<div className="scene-edges">
			<div className="scene-edge-left">{leftIllustration}</div>
			<div className="scene-edge-right">{rightIllustration}</div>
		</div>
	);
}
