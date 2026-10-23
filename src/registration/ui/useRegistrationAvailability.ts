import { useEffect, useState } from "react";
import { Effect } from "effect";
import { RegistrationAvailabilitySchema } from "../schema/RegistrationAvailabilitySchema";

/** Prerender stays neutral; visibility resumes a bounded read without polling. */
export function useRegistrationAvailability() {
	const [availability, setAvailabilityFn] = useState<RegistrationAvailabilitySchema.Type>();
	useEffect(() => {
		const controller = new AbortController();
		let pending = false;
		const readFx = Effect.abortSignal.pipe(
			Effect.flatMap((signal) =>
				Effect.tryPromise(async () => {
					const response = await fetch("/api/registration", {
						signal,
						credentials: "omit",
					});
					if (!response.ok) throw new Error("Registration availability is unavailable.");
					return RegistrationAvailabilitySchema.parse(await response.json());
				}),
			),
			// The read scope also aborts unread error bodies on ordinary failure.
			Effect.scoped,
			Effect.timeout("8 seconds"),
			Effect.orElseSucceed(
				() =>
					({
						status: "unavailable",
					}) as const,
			),
		);
		const refreshFn = () => {
			if (pending || document.visibilityState === "hidden") return;
			pending = true;
			void Effect.runPromiseExit(readFx, {
				signal: controller.signal,
			}).then((exit) => {
				pending = false;
				if (!controller.signal.aborted && exit._tag === "Success")
					setAvailabilityFn(exit.value);
			});
		};
		document.addEventListener("visibilitychange", refreshFn);
		window.addEventListener("focus", refreshFn);
		refreshFn();
		return () => {
			controller.abort();
			document.removeEventListener("visibilitychange", refreshFn);
			window.removeEventListener("focus", refreshFn);
		};
	}, []);
	return availability;
}
