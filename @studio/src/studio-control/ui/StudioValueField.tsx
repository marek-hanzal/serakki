import { match } from "ts-pattern";
import type { ReactNode } from "react";

import { StudioInfoTooltip } from "~studio/studio-control/ui/StudioInfoTooltip";
import { readDataUiFn } from "~studio/ui/fn/readDataUiFn";

interface StudioValueLabelProps {
	readonly description?: ReactNode;
	readonly label: string;
	readonly labelSuffix?: ReactNode;
	readonly required?: boolean;
}

const StudioValueLabel = ({
	description,
	label,
	labelSuffix,
	required = false,
}: StudioValueLabelProps) => (
	<span className="flex h-5 min-w-0 items-center gap-1 leading-5">
		<span className="font-semibold text-foreground">{label}</span>
		{required ? <span className="size-1.5 shrink-0 rounded-full bg-accent" /> : null}
		{description === undefined ? null : <StudioInfoTooltip content={description} />}
		{labelSuffix}
	</span>
);

/** All field kinds place their control directly below the same label row; feedback owns its gap. */
export const StudioValueField = ({
	as: Root = "label",
	children,
	dataUi = "StudioValueField",
	description,
	error,
	fill = false,
	label,
	labelSuffix,
	labelVisible = true,
	required = false,
}: StudioValueLabelProps & {
	readonly as?: "label" | "div" | "fieldset";
	readonly children: ReactNode;
	readonly dataUi?: string;
	readonly error?: string;
	readonly fill?: boolean;
	readonly labelVisible?: boolean;
}) => {
	const heading = (
		<StudioValueLabel
			description={description}
			label={label}
			labelSuffix={labelSuffix}
			required={required}
		/>
	);
	return (
		<Root
			className="grid min-w-0 content-start gap-0 text-sm data-[ui-fill=true]:h-full data-[ui-fill=true]:grid-rows-[auto_minmax(0,1fr)] data-[ui-fill=true]:content-stretch"
			{...readDataUiFn({
				dataUi,
				state: {
					fill,
					// Native inputs own invalid targeting; only grouped choices target the wrapper.
					invalid: Root === "fieldset" ? error !== undefined : undefined,
				},
			})}
		>
			{match({
				labelVisible,
				Root,
			})
				.with(
					{
						labelVisible: false,
					},
					() => null,
				)
				.with(
					{
						Root: "fieldset",
					},
					() => <legend>{heading}</legend>,
				)
				.otherwise(() => heading)}
			{children}
			{error === undefined ? null : (
				<span className="mt-1.5 text-xs leading-5 text-danger">{error}</span>
			)}
		</Root>
	);
};
