import type { z } from "zod";
import type { InputSchema as LineInputSchema } from "~/production-input/schema/InputSchema";
import type { MaterialSchema } from "~/production-input/schema/MaterialSchema";
import { QueryDetail } from "~studio/item-authoring/ui/QueryDetail";
import { PackageOpen } from "lucide-react";
import { Status } from "~/primitive/ui/Status";

const InputRowClassName =
	"flex min-w-0 items-center justify-between gap-4 border-l-2 border-accent text-sm";

const MaterialInput = ({ input }: { readonly input: MaterialSchema.Type }) => {
	const eyebrow = (
		<span className="mb-1 block text-xs font-medium uppercase tracking-[0.08em] text-muted">
			Consumed
		</span>
	);
	return (
		<div
			className={InputRowClassName}
			data-ui="StudioProductionLineInput"
		>
			<QueryDetail
				query={input.query}
				eyebrow={eyebrow}
			/>
			<p className="shrink-0 text-right text-lg font-bold tabular-nums text-foreground">
				×{input.quantity} Required
			</p>
		</div>
	);
};

/** Presents the exact authored material requirements. */
export const ProductionLineInputs = ({
	input,
}: {
	readonly input: readonly z.infer<typeof LineInputSchema>[];
}) => {
	return (
		<section
			className="flex min-w-0 flex-1 flex-col"
			data-ui="StudioProductionLineInputs"
		>
			{input.length === 0 ? (
				<Status
					icon={PackageOpen}
					size="large"
					variant="flat"
					title="No inputs needed"
					description="This Line doesn’t need any materials."
				/>
			) : (
				<div className="flex flex-col gap-3">
					{input.map((entry, index) => (
						<MaterialInput
							input={entry}
							key={index}
						/>
					))}
				</div>
			)}
		</section>
	);
};
