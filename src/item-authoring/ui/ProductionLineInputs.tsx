import type { InputSchema as LineInputSchema } from "~/production-input/schema/InputSchema";
import { QuantityValue } from "~/item-definition/ui/QuantityValue";
import { QueryDetail } from "~/item-authoring/ui/QueryDetail";

const LineInput = ({ input }: { readonly input: LineInputSchema.Type }) => {
	const rowClassName =
		"flex min-w-0 items-center justify-between gap-4 border-l-2 border-accent text-sm";
	const eyebrow = (
		<span className="mb-1 block text-xs font-medium uppercase tracking-[0.08em] text-muted">
			{input.mode === "consume" ? "Consumed" : "Reserved"}
		</span>
	);
	return (
		<div
			className={rowClassName}
			data-ui="StudioProductionLineInput"
		>
			<QueryDetail
				query={input.query}
				eyebrow={eyebrow}
			/>
			<p className="shrink-0 text-right text-lg font-bold tabular-nums text-foreground">
				×<QuantityValue quantity={input.quantity} /> Required
			</p>
		</div>
	);
};

/** Presents every material requirement for one production line. */
export const ProductionLineInputs = ({
	emptyLabel,
	input,
}: {
	readonly emptyLabel?: string;
	readonly input: readonly LineInputSchema.Type[];
}) => {
	return (
		<section
			className="min-w-0"
			data-ui="StudioProductionLineInputs"
		>
			{input.length === 0 ? (
				<p className="py-3 text-sm text-muted">{emptyLabel ?? "No inputs"}</p>
			) : (
				<div className="flex flex-col gap-3">
					{input.map((entry, index) => (
						<LineInput
							input={entry}
							key={entry.type + ":" + index}
						/>
					))}
				</div>
			)}
		</section>
	);
};
