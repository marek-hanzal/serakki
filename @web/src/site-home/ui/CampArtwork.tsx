import { readWebsiteImageSourceFn } from "~web/site-artwork/fn/readWebsiteImageSourceFn";
import { create } from "motion/react-m";
import { useCampArtworkController } from "~web/site-home/ui/useCampArtworkController";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";
import { ArtworkImage } from "~web/site-artwork/ui/ArtworkImage";

const MotionArtworkImage = create(ArtworkImage);

/** Local wall-clock lighting ends when the camp yields to its next scroll illustration. */
export function CampArtwork() {
	const { dayRef, nightRef, daytime, nightLoaded, nightOpacity } = useCampArtworkController();
	return (
		<div
			className="absolute inset-0 size-full object-contain"
			{...readDataUiFn({
				dataUi: "CampArtwork",
				state: {
					daytime,
				},
			})}
		>
			<ArtworkImage
				className="absolute inset-0 size-full object-contain"
				ref={dayRef}
				src={readWebsiteImageSourceFn("world-base-camp")}
				width="1254"
				height="1254"
				alt=""
				decoding="async"
				loading="lazy"
				data-ui-lighting="day"
			/>
			{nightLoaded && (
				<MotionArtworkImage
					className="absolute inset-0 size-full object-contain"
					ref={nightRef}
					src={readWebsiteImageSourceFn("world-lit-base-camp")}
					width="1254"
					height="1254"
					alt=""
					decoding="async"
					data-ui-lighting="night"
					style={{
						opacity: nightOpacity,
					}}
				/>
			)}
		</div>
	);
}
