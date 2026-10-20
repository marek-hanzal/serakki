import { match } from "ts-pattern";
import { useStore } from "@tanstack/react-form";
import { PowerOff } from "lucide-react";
import type { OptionalCapability } from "~/item-authoring/type/OptionalCapability";
import { useFormSession } from "~/item-authoring/ui/useFormSession";
import { useTranslator } from "~/translation/ui/useTranslator";
import { LinkButton } from "~/ui/ui/LinkButton";
import { Tooltip } from "~/ui/ui/Tooltip";
import { Mx } from "~/translation/ui/Mx";

const CapabilityHelp = ({ capability }: { readonly capability: OptionalCapability }) => {
	return match(capability)
		.with("production", () => {
			return <Mx label="Disable production help" />;
		})
		.with("merges", () => {
			return <Mx label="Disable merges help" />;
		})
		.with("lifetime", () => {
			return <Mx label="Disable Lifetime help" />;
		})
		.with("units", () => {
			return <Mx label="Item units help" />;
		})
		.with("interval", () => {
			return <Mx label="Disable Interval help" />;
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
	const translator = useTranslator();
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
				{translator.textFn("Disable")}
			</LinkButton>
		</Tooltip>
	);
};
