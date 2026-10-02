import { readWebsiteImageSourceFn } from "../../playground/config/websitePlayground";
import { useEffect, useRef, useState } from "react";
import { animate, motion, useMotionValue, useTransform } from "motion/react";
import { readMobileArtworkSourceFn } from "../../artwork/fn/readMobileArtworkSourceFn";
import { mobileMediaQuery } from "../../viewport/ui/useDesktopViewport";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";

/** Local wall-clock lighting ends when the camp yields to its next scroll illustration. */
export function CampArtwork() {
	const dayRef = useRef<HTMLImageElement>(null);
	const nightRef = useRef<HTMLImageElement>(null);
	const [daytime, setDaytime] = useState(true);
	const [nightLoaded, setNightLoaded] = useState(false);
	const nightOpacity = useMotionValue(0);
	const dayOpacity = useTransform(() => 1 - nightOpacity.get());
	useEffect(() => {
		const animation = animate(nightOpacity, daytime ? 0 : 1, {
			duration: 0.8,
			ease: "easeInOut",
		});
		return () => animation.stop();
	}, [
		daytime,
		nightOpacity,
	]);
	useEffect(() => {
		let timer = 0;
		let revision = 0;
		let disposed = false;
		const syncFn = () => {
			window.clearTimeout(timer);
			const request = ++revision;
			if (document.visibilityState !== "visible") return;
			const now = new Date();
			const hour = now.getHours();
			const day = hour >= 7 && hour < 17;
			const image = day ? dayRef.current : (nightRef.current ?? new Image());
			if (!day && nightRef.current === null && image !== null) {
				// Daytime visitors do not download the lantern artwork just to keep it transparent.
				image.src = window.matchMedia(mobileMediaQuery).matches
					? readMobileArtworkSourceFn(readWebsiteImageSourceFn("world-lit-base-camp"))
					: readWebsiteImageSourceFn("world-lit-base-camp");
			}
			// Keep the previous layer intact if loading fails or a newer clock reading wins.
			void image?.decode().then(
				() => {
					if (!disposed && revision === request) {
						if (!day) setNightLoaded(true);
						setDaytime(day);
					}
				},
				(cause) => {
					if (!disposed && revision === request)
						console.error("Camp artwork failed to load.", cause);
				},
			);
			timer = window.setTimeout(syncFn, 60_000);
		};
		syncFn();
		document.addEventListener("visibilitychange", syncFn);
		window.addEventListener("focus", syncFn);
		return () => {
			disposed = true;
			window.clearTimeout(timer);
			document.removeEventListener("visibilitychange", syncFn);
			window.removeEventListener("focus", syncFn);
		};
	}, []);
	return (
		<div
			{...readDataUiFn({
				dataUi: "CampArtwork",
				state: {
					daytime,
				},
			})}
		>
			<picture data-ui="ArtworkImage">
				<source
					media={mobileMediaQuery}
					srcSet={readMobileArtworkSourceFn(readWebsiteImageSourceFn("world-base-camp"))}
				/>
				<motion.img
					ref={dayRef}
					src={readWebsiteImageSourceFn("world-base-camp")}
					width="1254"
					height="1254"
					alt=""
					decoding="async"
					data-ui-lighting="day"
					style={{
						opacity: dayOpacity,
					}}
				/>
			</picture>
			{nightLoaded && (
				<picture data-ui="ArtworkImage">
					<source
						media={mobileMediaQuery}
						srcSet={readMobileArtworkSourceFn(
							readWebsiteImageSourceFn("world-lit-base-camp"),
						)}
					/>
					<motion.img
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
				</picture>
			)}
		</div>
	);
}
