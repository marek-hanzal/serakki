import { Markdown } from "~/primitive/ui/Markdown";
import { PowerOff } from "lucide-react";
import type { OptionalCapability } from "~studio/item-authoring/type/OptionalCapability";
import type { FormValues } from "~studio/item-authoring/type/FormValues";
import { useFormSession } from "~studio/item-authoring/ui/useFormSession";
import { LinkButton } from "~/primitive/ui/LinkButton";
import { Tooltip } from "~/primitive/ui/Tooltip";

const CapabilityHelp = {
	production:
		"Removes this Item's Production settings and recipes. Save keeps the removal. Discard restores the saved Production.",
	apply: "Removes this Item’s Apply rules and their recipes. Save keeps the removal. Discard restores the saved rules.",
	receive:
		"Removes this Item’s Receive rules and their recipes. Save keeps the removal. Discard restores the saved rules.",
	interval:
		"Removes all Intervals and their recipes. Save keeps the removal. Discard restores the saved Intervals.",
} satisfies Record<OptionalCapability, string>;

const isConfiguredFn = (value: FormValues, capability: OptionalCapability) => {
	switch (capability) {
		case "apply":
		case "receive":
			return value.interactions?.some(({ on }) => on === capability) ?? false;
		case "production":
		case "interval":
			return value[capability] !== undefined;
		default:
			return capability satisfies never;
	}
};

export const ItemSectionDisableControl = ({
	capability,
}: {
	readonly capability: OptionalCapability;
}) => {
	const { value, updateFn, pending } = useFormSession();
	if (!isConfiguredFn(value, capability)) return null;
	return (
		<Tooltip content={<Markdown>{CapabilityHelp[capability]}</Markdown>}>
			<LinkButton
				data-action={`disable ${capability}`}
				data-ui="ItemSectionDisableControl"
				className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap"
				disabled={pending}
				onClick={() =>
					updateFn((current) => {
						switch (capability) {
							case "apply":
							case "receive": {
								const next = current.interactions?.filter(
									({ on }) => on !== capability,
								);
								return {
									...current,
									interactions: next?.length === 0 ? undefined : next,
								};
							}
							case "production":
								return {
									...current,
									production: undefined,
								};
							case "interval":
								return {
									...current,
									interval: undefined,
								};
							default:
								return capability satisfies never;
						}
					})
				}
			>
				<PowerOff className="size-4" />
				Disable
			</LinkButton>
		</Tooltip>
	);
};
