import { match } from "ts-pattern";
import { useRegistrationAvailability } from "./useRegistrationAvailability";

export function RegistrationAvailability({ className = "" }: { readonly className?: string }) {
	const availability = useRegistrationAvailability();
	return (
		<p
			className={`m-0 min-h-5 text-sm leading-5 ${className}`}
			data-ui="RegistrationAvailability"
		>
			{match(availability)
				.with(undefined, () => "Checking places…")
				.with(
					{
						status: "open",
					},
					({ places }) => `About ${places} places remaining`,
				)
				.with(
					{
						status: "few",
					},
					() => "Fewer than 10 places remaining",
				)
				.with(
					{
						status: "closed",
					},
					() => "Registrations are currently closed",
				)
				.with(
					{
						status: "unavailable",
					},
					() => "We can’t check available places right now",
				)
				.exhaustive()}
		</p>
	);
}
