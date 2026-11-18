import { Info } from "lucide-react";
import { useSpaceTransitionNotice } from "./useSpaceTransitionNotice";

/** A non-blocking explanation above the normal Board transition. */
export const SpaceTransitionNotice = () => {
	const message = useSpaceTransitionNotice();
	if (message === null) return null;
	return (
		<div
			data-ui="SpaceTransitionNotice"
			className="pointer-events-none absolute inset-x-8 top-6 z-40 flex justify-center"
		>
			<div className="flex max-w-2xl items-center gap-3 rounded-lg border border-line bg-surface px-5 py-3 text-sm text-foreground shadow-lg">
				<Info className="size-5 shrink-0 text-accent" />
				<p>{message}</p>
			</div>
		</div>
	);
};
