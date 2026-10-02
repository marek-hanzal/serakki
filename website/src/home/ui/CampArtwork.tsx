import { useEffect, useRef, useState } from "react";
import { ArtworkImage } from "../../artwork/ui/ArtworkImage";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";

/** Local wall-clock lighting ends when the camp yields to its next scroll illustration. */
export function CampArtwork() {
	const dayRef = useRef<HTMLImageElement>(null);
	const nightRef = useRef<HTMLImageElement>(null);
	const [daytime, setDaytime] = useState(false);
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
			const image = day ? dayRef.current : nightRef.current;
			// Keep the previous layer intact if loading fails or a newer clock reading wins.
			void image?.decode().then(
				() => {
					if (!disposed && revision === request) setDaytime(day);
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
			<ArtworkImage
				ref={dayRef}
				src="/media/world/base-camp.webp"
				width="1254"
				height="1254"
				alt=""
				data-ui-lighting="day"
			/>
			<ArtworkImage
				ref={nightRef}
				src="/media/world/lit-base-camp.webp"
				width="1254"
				height="1254"
				alt=""
				data-ui-lighting="night"
			/>
		</div>
	);
}
