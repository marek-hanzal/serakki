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
		<div className="absolute left-[calc(-1_*_var(--scene-inset))] top-0 w-[100cqw] pointer-events-none select-none h-full">
			<div className="absolute w-[var(--scene-edge-size)] opacity-[0.45] z-[-2] left-[-140px] top-[var(--edge-left-top,_220px)] rotate-[-15deg] blur-[8px] [&_img]:size-full [&_img]:object-contain [&_[data-ui=ScrollArtwork]]:size-full [&_[data-ui=ScrollArtwork]]:object-contain [mask-image:linear-gradient(90deg,black_25%,transparent_95%)] aspect-square">
				{leftIllustration}
			</div>
			<div className="absolute w-[var(--scene-edge-size)] opacity-[0.45] z-0 right-[-130px] top-[var(--edge-right-top,_360px)] rotate-[12deg] blur-[8px] [&_img]:size-full [&_img]:object-contain [&_[data-ui=ScrollArtwork]]:size-full [&_[data-ui=ScrollArtwork]]:object-contain [mask-image:linear-gradient(270deg,black_25%,transparent_95%)] aspect-square">
				{rightIllustration}
			</div>
		</div>
	);
}
