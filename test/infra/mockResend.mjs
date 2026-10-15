import { writeFile } from "node:fs/promises";
import { createServer } from "node:http";

const portFile = process.argv[2];
if (!portFile || process.argv.length !== 3) {
	throw new Error("Usage: node test/infra/mockResend.mjs <port-file>");
}

const domains = new Map();
const keys = new Map();
let nextDomain = 1;
let nextKey = 1;

function records(domain) {
	const common = {
		ttl: "Auto",
		status: domain.status,
	};
	return [
		...[
			"a",
			"b",
			"c",
		].map((selector) => ({
			...common,
			record: "DKIM",
			name: `selector-${selector}._domainkey.${domain.name}`,
			type: "CNAME",
			value: `${selector}.dkim.resend.example`,
		})),
		{
			...common,
			record: "SPF",
			name: `send.${domain.name}`,
			type: "MX",
			value: `feedback-smtp.${domain.region}.amazonses.com`,
			priority: 10,
		},
		{
			...common,
			record: "SPF",
			name: `send.${domain.name}`,
			type: "TXT",
			value: "v=spf1 include:amazonses.com ~all",
		},
		{
			...common,
			record: "Receiving",
			name: domain.name,
			type: "MX",
			value: "inbound.resend.example",
			priority: 10,
		},
	];
}

function respond(response, status, value) {
	response.writeHead(status, {
		"Content-Type": "application/json",
	});
	response.end(JSON.stringify(value));
}

async function route(request, response) {
	if (request.headers.authorization !== "Bearer fixture-resend-key") {
		respond(response, 401, {
			message: "API key not found",
		});
		return;
	}
	const path = new URL(request.url, "http://127.0.0.1").pathname;
	let raw = "";
	for await (const chunk of request) raw += chunk;
	const body = raw ? JSON.parse(raw) : {};

	if (path.startsWith("/domains")) {
		routeDomain(request.method, path, body, response);
		return;
	}
	if (path.startsWith("/api-keys")) {
		routeKey(request.method, path, body, response);
		return;
	}
	respond(response, 404, {
		message: "Fixture route not found",
	});
}

function routeDomain(method, path, body, response) {
	if (path === "/domains" && method === "POST") {
		const id = `fixture-domain-${nextDomain++}`;
		const domain = {
			object: "domain",
			id,
			name: body.name,
			region: body.region ?? "us-east-1",
			created_at: "2000-01-01T00:00:00Z",
			status: "not_started",
			open_tracking: body.open_tracking ?? false,
			click_tracking: body.click_tracking ?? false,
			tls: body.tls ?? "opportunistic",
			capabilities: {
				sending: body.capabilities?.sending ?? "enabled",
				receiving: body.capabilities?.receiving ?? "disabled",
			},
		};
		domains.set(id, domain);
		respond(response, 200, {
			...domain,
			records: records(domain),
		});
		return;
	}
	if (path === "/domains" && method === "GET") {
		respond(response, 200, {
			object: "list",
			data: [
				...domains.values(),
			],
			has_more: false,
		});
		return;
	}
	const domainPath = path.match(/^\/domains\/([^/]+)(\/verify)?$/);
	if (domainPath) {
		const domain = domains.get(domainPath[1]);
		if (!domain) {
			respond(response, 404, {
				message: "Domain not found",
			});
			return;
		}
		if (domainPath[2] === "/verify" && method === "POST") {
			domain.status = "verified";
			respond(response, 200, {
				object: "domain",
				id: domain.id,
			});
			return;
		}
		if (!domainPath[2] && method === "GET") {
			respond(response, 200, {
				...domain,
				records: records(domain),
			});
			return;
		}
		if (!domainPath[2] && method === "PATCH") {
			domain.open_tracking = body.open_tracking ?? domain.open_tracking;
			domain.click_tracking = body.click_tracking ?? domain.click_tracking;
			domain.tls = body.tls ?? domain.tls;
			domain.capabilities = {
				...domain.capabilities,
				...body.capabilities,
			};
			domain.status = "not_started";
			respond(response, 200, {
				object: "domain",
				id: domain.id,
			});
			return;
		}
		if (!domainPath[2] && method === "DELETE") {
			domains.delete(domain.id);
			respond(response, 200, {
				object: "domain",
				id: domain.id,
			});
			return;
		}
	}
	respond(response, 404, {
		message: "Fixture route not found",
	});
}

function routeKey(method, path, body, response) {
	if (path === "/api-keys" && method === "POST") {
		const id = `fixture-key-${nextKey++}`;
		keys.set(id, {
			id,
			name: body.name,
			created_at: "2000-01-01T00:00:00Z",
			last_used_at: null,
		});
		respond(response, 200, {
			id,
			token: `re_fixture_${id}`,
		});
		return;
	}
	if (path === "/api-keys" && method === "GET") {
		respond(response, 200, {
			object: "list",
			data: [
				...keys.values(),
			],
			has_more: false,
		});
		return;
	}
	const keyPath = path.match(/^\/api-keys\/([^/]+)$/);
	if (keyPath) {
		const key = keys.get(keyPath[1]);
		if (!key) {
			respond(response, 404, {
				message: "API key not found",
			});
			return;
		}
		if (method === "PATCH") {
			key.name = body.name;
			respond(response, 200, {
				object: "api_key",
				id: key.id,
			});
			return;
		}
		if (method === "DELETE") {
			keys.delete(key.id);
			respond(response, 200, {
				object: "api_key",
				id: key.id,
			});
			return;
		}
	}
	respond(response, 404, {
		message: "Fixture route not found",
	});
}

const server = createServer((request, response) => {
	void route(request, response).catch((error) => {
		respond(response, 400, {
			message: error.message,
		});
	});
});
server.on("error", (error) => {
	console.error(error.message);
	process.exitCode = 1;
});
process.on("SIGTERM", () => server.close());
server.listen(0, "127.0.0.1", async () => {
	const address = server.address();
	try {
		await writeFile(portFile, `http://127.0.0.1:${address.port}/\n`);
	} catch (error) {
		console.error(error.message);
		process.exitCode = 1;
		server.close();
	}
});
