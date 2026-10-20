import { PencilRuler, Sparkle } from "lucide-react";
import { twMerge } from "tailwind-merge";

/** Studio's product entry and collection card share the same illustrated wordmark. */
export function MyStudioArtwork({
	className,
	wordmarkClassName,
}: {
	readonly className?: string;
	readonly wordmarkClassName?: string;
}) {
	return (
		<div
			className={twMerge(
				"relative isolate flex h-64 w-full flex-col items-center justify-center",
				className,
			)}
			data-ui="MyStudioArtwork"
		>
			<PencilRuler
				className="absolute top-5 right-10 size-7 -rotate-12 text-accent/65"
				strokeWidth={1.5}
			/>
			<Sparkle className="absolute bottom-[8%] left-10 size-5 rotate-12 text-muted/60" />
			<p className="mb-2 text-xl font-bold tracking-[-0.06em]">Serakki</p>
			<h2
				className={twMerge(
					"-rotate-6 text-[72px] leading-none font-bold italic tracking-[-0.07em] text-accent",
					wordmarkClassName,
				)}
			>
				Studio.
			</h2>
		</div>
	);
}
