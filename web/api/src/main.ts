import { Hono } from "hono";

const app = new Hono();

app.get("/", (context) => context.text("Hello from Serakki API"));
app.get("/api", (context) => context.text("Hello from Serakki API"));
app.get("/health", (context) =>
	context.json({
		status: "ok",
	}),
);

export default app;
