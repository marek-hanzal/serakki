import { Undo2 } from "lucide-react";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { StudioValueField } from "~/studio-control/ui/StudioValueField";
import { StudioInputClassName } from "~/studio-control/constant/StudioInputClassName";
import { StudioIconButton } from "~/studio-control/ui/StudioIconButton";
import type { StudioValueControlProps } from "~/studio-control/type/StudioValueControlProps";

export const StudioTextControl = ({
	autoComplete,
	clearLabel,
	description,
	error,
	label,
	name,
	onBlurFn,
	onChangeFn,
	placeholder,
	readOnly,
	required = true,
	value,
}: {
	readonly autoComplete?: string;
	readonly clearLabel?: string;
	readonly onChangeFn: (value: string) => void;
	readonly placeholder?: string;
	readonly readOnly?: boolean;
	readonly value: string;
} & StudioValueControlProps.Named) => (
	<StudioValueField
		description={description}
		error={error}
		label={label}
		required={required}
	>
		<div className="flex min-w-0 items-center gap-3">
			<input
				type="text"
				name={name}
				value={value}
				autoComplete={autoComplete}
				className={`${StudioInputClassName} min-w-0 flex-1`}
				placeholder={placeholder}
				readOnly={readOnly}
				onBlur={onBlurFn}
				onChange={(event) => onChangeFn(event.currentTarget.value)}
				{...readDataUiFn({
					dataUi: "StudioTextControlInput",
					state: {
						invalid: error !== undefined,
					},
				})}
			/>
			{clearLabel === undefined ? null : (
				<StudioIconButton
					type="button"
					data-action={`clear ${label.toLowerCase()}`}
					title={clearLabel}
					disabled={readOnly || value === ""}
					onClick={() => onChangeFn("")}
				>
					<Undo2 className="size-4" />
				</StudioIconButton>
			)}
		</div>
	</StudioValueField>
);
