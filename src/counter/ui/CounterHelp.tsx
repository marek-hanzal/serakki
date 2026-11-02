import { Markdown } from "~/ui/ui/Markdown";

export const CounterHelp = {
	title: "Counters",
	content: (
		<Markdown>
			{
				"Counters track values such as **Energy**, **Water** or **Heat**. Define them here on the Item; every live instance keeps its own values.\n\nGive each Counter one English **Name**. Studio and players use that same name, translated through the pack's ordinary translation tools. Names need not be unique; references use the Counter's immutable identity. Replace creates a fresh identity using its own initial values; names never transfer values between Items.\n\nEnter an **Initial value** explicitly and supply a **Minimum**, a **Maximum**, or both. A missing minimum allows negative values. Values support two decimal places, within the technical range −1,000,000 to 1,000,000. An initial value is a starting value, not an implied maximum.\n\nFor example, Energy can start at **6**, with a minimum of **0** and a maximum of **10**. A Counter outcome adding 8 reaches 10; subtracting 20 reaches 0. Zero leaves the Item alive. Use a Counter Rule when an action requires enough Energy.\n\nSelect **Influences** to change an existing bound when their Conditions pass. Each bound can have multipliers and signed adjustments. Multipliers combine first, then adjustments are added. A missing bound cannot be modified.\n\nAt the end of every simulation step, all Counter Influences read one shared snapshot. Their effective bounds and values settle together. A lower maximum or higher minimum clips the current value; widening a bound does not refill it. Changes caused by that clipping influence the following step.\n\nSaved games keep the value and the bounds actually used. Loading does not perform an extra evaluation. A new identity starts from its explicit initial values.\n\nUse **Rules inside Conditions** for Counter requirements and **Lines** for Counter outcomes. Selected-Item rules pass when any matching instance meets the requirement. Selected-Item outcomes update every matching instance. Each operation clips its own result before the next operation. All these sections share this Item's Save and Discard."
			}
		</Markdown>
	),
};
