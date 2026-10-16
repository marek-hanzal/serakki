import { readWebsiteImageSourceFn } from "~/site-playground/config/websitePlayground";
import { motion } from "motion/react";
import { useCampArtworkController } from "~/site-home/ui/useCampArtworkController";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { ArtworkImage } from "~/site-artwork/ui/ArtworkImage";

const MotionArtworkImage = motion.create(ArtworkImage);

/** Local wall-clock lighting ends when the camp yields to its next scroll illustration. */
export function CampArtwork() {
	const { dayRef, nightRef, daytime, nightLoaded, nightOpacity } = useCampArtworkController();
	return (
		<div
			{...readDataUiFn({
				dataUi: "CampArtwork",
				state: {
					daytime,
				},
			})}
		>
			<ArtworkImage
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
