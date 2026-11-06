import type { InputSchema as LineInputSchema } from "~/production-input/schema/InputSchema";
import type { MaterialSchema } from "~/production-input/schema/MaterialSchema";
import type { CounterInputSchema } from "~/production-input/schema/CounterInputSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { readCounterInputPresentationFn } from "~/production-authoring/fn/readCounterInputPresentationFn";
import { QueryDetail } from "~/item-authoring/ui/QueryDetail";
import { Gauge, PackageOpen } from "lucide-react";
import { match } from "ts-pattern";
import { Status } from "~/ui/ui/Status";

const InputRowClassName =
	"flex min-w-0 items-center justify-between gap-4 border-l-2 border-accent text-sm";

const MaterialInput = ({ input }: { readonly input: MaterialSchema.Type }) => {
	const eyebrow = (
		<span className="mb-1 block text-xs font-medium uppercase tracking-[0.08em] text-muted">
			{input.mode === "consume" ? "Consumed" : "Reserved"}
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

const CounterInput = ({
	input,
	ownerItem,
	selfItemUid,
}: {
	readonly input: CounterInputSchema.Type;
	readonly selfItemUid?: string | null;
	readonly ownerItem?: Pick<ItemSchema.Type, "uid" | "title" | "counters">;
}) => {
	const project = useStudioProject();
	const presentation = readCounterInputPresentationFn({
		input,
		ownerItem,
		selfItemUid,
		items: project.config.itemById,
	});
	return (
		<div
			className={InputRowClassName}
			data-ui="StudioProductionLineCounterInput"
		>
			<div className="grid min-w-0 gap-2 pl-3">
				<div>
					<span className="mb-1 block text-xs font-medium uppercase tracking-[0.08em] text-muted">
						Counter cost
					</span>
					<p className="flex min-w-0 items-center gap-2 font-semibold text-foreground">
						<Gauge className="size-4 shrink-0 text-accent" />
						{presentation.counterLabel}
					</p>
				</div>
				{match(input.target)
					.with(
						{
							type: "self",
						},
						() => <span className="text-xs text-muted">{presentation.payerLabel}</span>,
					)
					.with(
						{
							type: "query",
						},
						({ itemUid, distance }) => (
							<QueryDetail
								query={{
									selector: {
										type: "item",
										itemUid,
									},
									distance,
								}}
								heading="One payer"
							/>
						),
					)
					.exhaustive()}
			</div>
			<p className="shrink-0 text-right text-lg font-bold tabular-nums text-foreground">
				−{presentation.costLabel}
			</p>
		</div>
	);
};

/** Presents material ownership and Counter payments as distinct authored requirements. */
export const ProductionLineInputs = ({
	input,
	ownerItem,
	selfItemUid,
}: {
	readonly input: readonly LineInputSchema.Type[];
	readonly selfItemUid?: string | null;
	readonly ownerItem?: Pick<ItemSchema.Type, "uid" | "title" | "counters">;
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
					description="This Line doesn’t need any materials or Counter payments."
				/>
			) : (
				<div className="flex flex-col gap-3">
					{input.map((entry, index) =>
						match(entry)
							.with(
								{
									type: "materials",
								},
								(material) => (
									<MaterialInput
										input={material}
										key={`materials:${index}`}
									/>
								),
							)
							.with(
								{
									type: "counter",
								},
								(counter) => (
									<CounterInput
										input={counter}
										ownerItem={ownerItem}
										selfItemUid={selfItemUid}
										key={`counter:${index}`}
									/>
								),
							)
							.exhaustive(),
					)}
				</div>
			)}
		</section>
	);
};
