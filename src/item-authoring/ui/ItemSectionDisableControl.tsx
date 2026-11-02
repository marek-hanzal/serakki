import { Markdown } from "~/ui/ui/Markdown";
import { match } from "ts-pattern";
import { useStore } from "@tanstack/react-form";
import { PowerOff } from "lucide-react";
import type { OptionalCapability } from "~/item-authoring/type/OptionalCapability";
import { useFormSession } from "~/item-authoring/ui/useFormSession";
import { LinkButton } from "~/ui/ui/LinkButton";
import { Tooltip } from "~/ui/ui/Tooltip";

const CapabilityHelp = {
	production:
		"Removes this Item's Production settings and bindings. Local Line definitions stay in **Lines**. Save keeps the removal; Discard restores the saved Production.",
	apply: "Removes this Item’s Apply rules. Receive rules and local Lines stay unchanged. Save keeps the removal; Discard restores the saved rules.",
	receive:
		"Removes this Item’s Receive rules. Apply rules and local Lines stay unchanged. Save keeps the removal; Discard restores the saved rules.",
	lifetime:
		"Removes the Lifetime timer and its Line references. Local Line definitions stay in **Lines**. Save keeps the removal; Discard restores the saved Lifetime.",
	interval:
		"Removes the Interval timer and its Line references. Local Line definitions stay in **Lines**. Save keeps the removal; Discard restores the saved Interval.",
} satisfies Record<OptionalCapability, string>;

/** Capability removal never deletes a reusable local Line definition. */
export const ItemSectionDisableControl = ({
	capability,
}: {
	readonly capability: OptionalCapability;
}) => {
	const { form, isSaving } = useFormSession();
	const configured = useStore(form.store, ({ values }) =>
		match(capability)
			.with(
				"apply",
				"receive",
				(direction) => values.interactions?.some(({ on }) => on === direction) ?? false,
			)
			.otherwise((field) => values[field] !== undefined),
	);
	if (!configured) return null;
	return (
		<Tooltip content={<Markdown>{CapabilityHelp[capability]}</Markdown>}>
			<LinkButton
				data-action={`disable ${capability}`}
				data-ui="ItemSectionDisableControl"
				className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap"
				disabled={isSaving}
				onClick={() => {
					match(capability)
						.with("apply", "receive", (direction) => {
							const next = form.state.values.interactions?.filter(
								({ on }) => on !== direction,
							);
							form.setFieldValue(
								"interactions",
								next?.length === 0 ? undefined : next,
							);
						})
						.otherwise((field) => form.setFieldValue(field, undefined));
				}}
			>
				<PowerOff className="size-4" />
				Disable
			</LinkButton>
		</Tooltip>
	);
};
