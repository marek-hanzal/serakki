import { Markdown } from "~/ui/ui/Markdown";
import { match } from "ts-pattern";
import { useStore } from "@tanstack/react-form";
import { PowerOff } from "lucide-react";
import type { OptionalCapability } from "~/item-authoring/type/OptionalCapability";
import { useFormSession } from "~/item-authoring/ui/useFormSession";

import { LinkButton } from "~/ui/ui/LinkButton";
import { Tooltip } from "~/ui/ui/Tooltip";

const CapabilityHelp = ({ capability }: { readonly capability: OptionalCapability }) => {
	return match(capability)
		.with("production", () => {
			return (
				<Markdown>
					{
						"Removes manual production lines with their requirements, rules and output. Lifetime and Interval lines stay in their own tabs.\n\nThe queue size stays ready for future lines. **Discard** restores the saved Production.\n"
					}
				</Markdown>
			);
		})
		.with("merges", () => {
			return (
				<Markdown>
					{
						"Removes every merge started by this item, including extra outputs.\n\n**Save** keeps the removal. **Discard** restores the saved merges.\n"
					}
				</Markdown>
			);
		})
		.with("lifetime", () => {
			return (
				<Markdown>
					Removes the lifetime timer, its rules and Lifetime lines. Unit lines stay in
					Units. Save keeps the removal; Discard restores them.
				</Markdown>
			);
		})
		.with("units", () => {
			return (
				<Markdown>
					{
						"Units are a spendable amount inside each item: health, fuel, charges, whatever fits your game.\n\n**Units** sets the amount for every new item. Spending the last Unit ends the item and can start one of the ending jobs you add in this tab.\n"
					}
				</Markdown>
			);
		})
		.with("interval", () => {
			return (
				<Markdown>
					Removes the interval timer and its lines. Save keeps the removal; Discard
					restores them.
				</Markdown>
			);
		})
		.exhaustive();
};

/** Clears only the named capability in the local form; the form session owns persistence. */
export const ItemSectionDisableControl = ({
	capability,
}: {
	readonly capability: OptionalCapability;
}) => {
	const { form, isSaving } = useFormSession();

	const configured = useStore(form.store, ({ values }) => {
		return match(capability)
			.with("production", () => {
				return values.lines?.some((line) => line.trigger === "manual") ?? false;
			})
			.with("merges", () => {
				return (values.merge?.length ?? 0) > 0;
			})
			.with("lifetime", () => {
				return (
					values.lifetime !== undefined ||
					(values.lines?.some((line) => line.terminationCause === "expired") ?? false)
				);
			})
			.with("units", () => {
				return (
					values.units !== undefined ||
					(values.lines?.some((line) => line.terminationCause === "depleted") ?? false)
				);
			})
			.with(
				"interval",
				() =>
					values.interval !== undefined ||
					(values.lines?.some((line) => line.trigger === "clock-interval") ?? false),
			)
			.exhaustive();
	});
	if (!configured) return null;
	return (
		<Tooltip content={<CapabilityHelp capability={capability} />}>
			<LinkButton
				data-action={`disable ${capability}`}
				className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap"
				data-ui="ItemSectionDisableControl"
				disabled={isSaving}
				onClick={() => {
					match(capability)
						.with("production", () => {
							form.setFieldValue(
								"lines",
								(form.state.values.lines ?? []).filter(
									(line) => line.trigger !== "manual",
								),
							);
						})
						.with("merges", () => {
							form.setFieldValue("merge", undefined);
						})
						.with("lifetime", () => {
							form.setFieldValue("lifetime", undefined);
							form.setFieldValue(
								"lines",
								(form.state.values.lines ?? []).filter(
									(line) => line.terminationCause !== "expired",
								),
							);
						})
						.with("units", () => {
							form.setFieldValue("units", undefined);
							form.setFieldValue(
								"lines",
								(form.state.values.lines ?? []).filter(
									(line) => line.terminationCause !== "depleted",
								),
							);
						})
						.with("interval", () => {
							form.setFieldValue("interval", undefined);
							form.setFieldValue(
								"lines",
								(form.state.values.lines ?? []).filter(
									(line) => line.trigger !== "clock-interval",
								),
							);
						})
						.exhaustive();
				}}
			>
				<PowerOff className="size-4" />
				Disable
			</LinkButton>
		</Tooltip>
	);
};
