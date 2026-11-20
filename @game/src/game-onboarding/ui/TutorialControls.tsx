import type { PropsWithChildren } from "react";
import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";

const Keycap = ({ children }: PropsWithChildren) => (
	<kbd className="inline-flex h-7 min-w-[26px] items-center justify-center rounded border border-b-2 border-control-border bg-surface-raised px-[7px] font-[inherit] text-[13px] leading-none font-semibold text-foreground shadow-sm">
		{children}
	</kbd>
);

/** Always-visible controls reinforce the native Board interaction shown immediately above. */
export const TutorialControls = ({
	dense,
	portal,
}: {
	readonly dense: boolean;
	readonly portal: boolean;
}) => {
	const { translate } = useGameTranslation();
	return (
		<div
			className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-3 text-sm text-muted data-[ui-dense=true]:mt-2"
			{...readDataUiFn({
				dataUi: "TutorialControls",
				state: {
					dense,
				},
			})}
		>
			<span className="inline-flex items-center gap-2 whitespace-nowrap">
				<Keycap>{translate("Click")}</Keycap>
				{translate(portal ? "enter" : "details")}
			</span>
			<span className="inline-flex items-center gap-2 whitespace-nowrap">
				<Keycap>{translate("Drag")}</Keycap>
				{translate("move / interact")}
			</span>
			<span className="inline-flex items-center gap-2 whitespace-nowrap">
				<span className="inline-flex gap-1">
					<Keycap>W</Keycap>
					<Keycap>A</Keycap>
					<Keycap>S</Keycap>
					<Keycap>D</Keycap>
				</span>
				{translate("pan view")}
			</span>
			<span className="inline-flex items-center gap-2 whitespace-nowrap">
				<Keycap>{translate("Wheel")}</Keycap>
				{translate("zoom")}
			</span>
			<span className="inline-flex items-center gap-2 whitespace-nowrap">
				<Keycap>{translate("Zero")}</Keycap>
				{translate("whole play area")}
			</span>
		</div>
	);
};
