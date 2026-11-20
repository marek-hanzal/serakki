const lightingPercent = new Intl.NumberFormat("en", {
	style: "percent",
	maximumFractionDigits: 1,
});

/** Formats a unit lighting intensity or strength for Atmosphere panel summaries. */
export const formatLightingPercentFn = (value: number): string => lightingPercent.format(value);
