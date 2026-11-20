import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { useGamePackTranslation } from "~/game-presentation/ui/useGamePackTranslation";
import { match } from "ts-pattern";
import { CircleCheck, CircleAlert, Scan } from "lucide-react";

import { useGameEngine } from "~/game-presentation/ui/useGameEngine";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";
import { ItemDetailArtwork } from "~/item-detail/ui/ItemDetailArtwork";
import type { ItemLineInput } from "~/item-detail/type/ItemLineInput";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { selectItemsFn } from "~/item-definition/fn/selectItemsFn";

/** Lists accepted definitions, independently of current Board availability. */
const GroupInputMembers = ({ groupUid }: { readonly groupUid: IdSchema.Type }) => {
	const game = useGameEngine();
	const { translate } = useGameTranslation();
	const { translateItemFn } = useGamePackTranslation();
	const items = selectItemsFn({
		items: [
			...game.config.itemById.values(),
		],
		selector: {
			type: "group",
			groupUid,
		},
	});
	return (
		<div
			className="grid gap-2 border-t border-line/60 pt-3"
			data-ui="ItemLineInputGroupMembers"
		>
			<strong className="text-xs font-semibold text-foreground">
				{translate("Any of these Items")}
			</strong>
			<div className="grid max-h-60 gap-2 overflow-y-auto">
				{items.map((item) => (
					<div
						key={item.uid}
						className="flex min-w-0 items-center gap-2"
					>
						<ItemDetailArtwork
							itemUid={item.uid}
							className="size-10 shrink-0"
						/>
						<span className="min-w-0 text-xs leading-5 text-foreground">
							{translateItemFn(item.uid, "title", item.title)}
						</span>
					</div>
				))}
			</div>
		</div>
	);
};

// Material inputs read only eligible Board stock.
const inputReachDescription = {
	any: "Anywhere on the same board as this item.",
	self: "On the same square as this item.",
	close: "On a neighboring square, including diagonals.",
	"near-close": "One or two squares away, including diagonals.",
	near: "Exactly two squares away, including diagonals.",
	far: "Anywhere else on the same board as this item.",
} satisfies Record<ItemLineInput["distance"], string>;

/** Requirements and current allocation are facts, not a second input interaction surface. */
export const ItemLineInputTooltip = ({
	input,
	title,
}: {
	readonly input: ItemLineInput;
	readonly title: string;
}) => {
	const { translate } = useGameTranslation();
	const status = match(input)
		.with(
			{
				ready: undefined,
				paid: false,
			},
			() => ({
				kind: "reference",
				icon: Scan,
				label: translate("Reference"),
			}),
		)
		.with(
			{
				paid: true,
			},
			() => ({
				kind: "paid",
				icon: CircleCheck,
				label: translate("Paid when work started."),
			}),
		)
		.with(
			{
				ready: true,
			},
			() => ({
				kind: "ready",
				icon: CircleCheck,
				label: translate("Ready for this recipe."),
			}),
		)
		.otherwise(() => ({
			kind: "missing",
			icon: CircleAlert,
			label: translate("You still need this ingredient."),
		}));
	const StatusIcon = status.icon;
	return (
		<div
			className="group/input-tooltip grid gap-3"
			{...readDataUiFn({
				dataUi: "ItemLineInputTooltip",
				state: {
					status: status.kind,
				},
			})}
		>
			<div className="grid gap-1.5">
				<strong className="text-sm leading-5 font-semibold text-foreground">{title}</strong>
				<div className="flex items-start gap-2 text-muted">
					<StatusIcon className="mt-0.5 size-4 shrink-0 text-subtle group-data-[ui-status=available]/input-tooltip:text-accent group-data-[ui-status=ready]/input-tooltip:text-success group-data-[ui-status=partial]/input-tooltip:text-warning" />
					<span className="min-w-0 leading-5">{status.label}</span>
				</div>
			</div>
			{input.selector.type === "group" ? (
				<GroupInputMembers groupUid={input.selector.groupUid} />
			) : null}
			<div
				className="grid auto-cols-fr grid-flow-col gap-3 border-t border-line/60 pt-3 tabular-nums"
				data-ui="ItemLineInputTooltipQuantities"
			>
				<div className="grid content-start gap-0.5">
					<span className="text-[0.6875rem] leading-4 text-muted">
						{translate("Required")}
					</span>
					<strong className="text-base leading-6 font-semibold text-foreground">
						{input.quantity}
					</strong>
				</div>
				{input.availableQuantity === undefined ? null : (
					<div className="grid content-start gap-0.5">
						<span className="text-[0.6875rem] leading-4 text-muted">
							{translate("Available")}
						</span>
						<strong className="text-base leading-6 font-semibold text-foreground">
							{input.availableQuantity}
						</strong>
					</div>
				)}
			</div>
			<div
				className="flex items-start gap-2 border-t border-line/60 pt-3"
				data-ui="ItemLineInputTooltipDistance"
			>
				<Scan className="mt-0.5 size-3.5 shrink-0 text-subtle" />
				<p className="min-w-0 text-[0.6875rem] leading-[1.125rem] text-muted">
					{translate(inputReachDescription[input.distance])}{" "}
				</p>
			</div>
		</div>
	);
};
