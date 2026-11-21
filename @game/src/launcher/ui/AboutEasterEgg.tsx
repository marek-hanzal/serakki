import { useRef } from "react";
import { CornerPortraitPeek } from "~/launcher/ui/CornerPortraitPeek";
import { FallingPortrait } from "~/launcher/ui/FallingPortrait";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";

const fallingPortraitPool = Array.from(
	{
		length: 8,
	},
	(_, index) => ({
		id: `falling-portrait-${index}`,
		initialDelayMs: index * 1_500,
	}),
);

const corners = [
	"top-left",
	"top-right",
	"bottom-left",
	"bottom-right",
] as const;

/** Renders the delayed About-page portrait easter egg without replacing its stable DOM pool. */
export const AboutEasterEgg = ({ active }: { readonly active: boolean }) => {
	const containerRef = useRef<HTMLDivElement>(null);

	return (
		<div
			className="pointer-events-none relative size-full overflow-hidden"
			ref={containerRef}
			{...readDataUiFn({
				dataUi: "AboutEasterEgg",
				state: {
					active,
				},
			})}
		>
			{fallingPortraitPool.map(({ id, initialDelayMs }) => (
				<FallingPortrait
					active={active}
					containerRef={containerRef}
					initialDelayMs={initialDelayMs}
					key={id}
				/>
			))}
			{corners.map((corner) => (
				<CornerPortraitPeek
					active={active}
					corner={corner}
					key={corner}
				/>
			))}
		</div>
	);
};
