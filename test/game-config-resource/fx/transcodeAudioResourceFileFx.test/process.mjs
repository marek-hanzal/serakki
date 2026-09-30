import { appendFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const [mode, events, ...args] = process.argv.slice(2);
const phase = args.includes("-progress") ? "analysis" : "conversion";
const target = args.at(-1);
const record = (event) => appendFileSync(events, `${JSON.stringify(event)}\n`);
record({
	phase,
	pid: process.pid,
	args,
});

if (mode === `wait-${phase}` || mode === "overflow") {
	process.on("SIGTERM", () =>
		record({
			signal: "SIGTERM",
			temporaryExists: existsSync(dirname(target)),
		}),
	);
	setInterval(() => {}, 100);
	setTimeout(() => {
		if (phase === "conversion") {
			mkdirSync(dirname(target), {
				recursive: true,
			});
			writeFileSync(target, "late output");
		}
		record({
			late: phase,
		});
	}, 5000);
	if (mode === "overflow") process.stdout.write(Buffer.alloc(2 * 1024 * 1024, 120));
} else if (mode === `fail-${phase}`) {
	process.stderr.write("synthetic processing failure\n");
	process.exitCode = 13;
} else if (phase === "analysis") {
	process.stdout.write("out_time_us=10000000\n");
	if (mode !== "no-silence") {
		process.stderr.write(
			"silence_start: 0\nsilence_end: 0.4\nsilence_start: 9\nsilence_end: 10\n",
		);
	}
} else {
	writeFileSync(target, "converted audio");
}
