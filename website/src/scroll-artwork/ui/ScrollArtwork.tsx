import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { useScrollArtworkController } from "./useScrollArtworkController";

interface Props extends useScrollArtworkController.Props {
	readonly className: string;
}

export function ScrollArtwork({ initialSource, rules, className }: Props) {
	const artwork = useScrollArtworkController({
		initialSource,
		rules,
	});
	return (
		<div
			ref={artwork.hostRef}
			className={className}
			{...readDataUiFn({
				dataUi: "ScrollArtwork",
				state: {
					fading: artwork.fading,
				},
			})}
		>
			{artwork.previousSource !== undefined && (
				<img
					src={artwork.previousSource}
					width="1254"
					height="1254"
					alt=""
					data-ui-layer="previous"
				/>
			)}
			<img
				key={artwork.source}
				src={artwork.source}
				width="1254"
				height="1254"
				alt=""
				data-ui-layer="current"
				onAnimationEnd={artwork.finishFadeFn}
			/>
		</div>
	);
}
