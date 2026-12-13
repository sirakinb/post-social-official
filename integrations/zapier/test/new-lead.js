// Runs the app against a stand-in for Post Social's API on this machine: `npm test`.
const assert = require("node:assert");
const http = require("node:http");
const { after, before, test } = require("node:test");

const calls = [];
const server = http.createServer((request, response) => {
  let body = "";
  request.on("data", (chunk) => (body += chunk));
  request.on("end", () => {
    calls.push({ method: request.method, url: request.url, auth: request.headers.authorization, body: body ? JSON.parse(body) : null });
    const send = (status, json) => (response.writeHead(status, { "Content-Type": "application/json" }), response.end(JSON.stringify(json)));
    if (request.headers.authorization !== "Bearer ps_live_good") return send(401, { error: { message: "Invalid API key." } });
    if (request.url === "/me") return send(200, { workspace: { id: "w1", name: "Maker Studio" }, key: { name: "Zapier", mode: "live" } });
    if (request.url === "/integrations/webhooks" && request.method === "POST") return send(201, { integration: { id: "int-1" }, signing_secret: "whsec_x" });
    if (request.url === "/integrations/int-1" && request.method === "DELETE") return send(200, { deleted: true });
    if (request.url.startsWith("/leads")) return send(200, { leads: [lead] });
    if (request.url === "/automations") return send(200, { enabled: true, automations: [{ id: "auto-1", name: "Free guide", keywords: ["guide"] }] });
    send(404, { error: { message: "Not found." } });
  });
});

const lead = {
  id: "run-1", event: "lead.created", created_at: "2026-12-12T15:04:05.000Z",
  lead: { email: "jay@example.com", username: "jay", name: "Jay", platform: "instagram" },
  automation: { id: "auto-1", name: "Free guide", keywords: ["guide", "link"] },
  account: { platform: "instagram", handle: "maker" },
  comment: { text: "GUIDE please", platform_post_id: "p9" },
};

let appTester;
let App;
before(async () => {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  process.env.POSTSOCIAL_API_URL = `http://127.0.0.1:${server.address().port}`;
  const zapier = require("zapier-platform-core");
  App = require("../index");
  appTester = zapier.createAppTester(App);
});
after(() => server.close());

const authData = { apiKey: "ps_live_good" };

test("signs in with an API key and names the connection after the workspace", async () => {
  const me = await appTester(App.authentication.test, { authData });
  assert.equal(me.workspace.name, "Maker Studio");
  assert.equal(calls.at(-1).auth, "Bearer ps_live_good");
  assert.equal(App.authentication.connectionLabel(null, { inputData: me }), "Maker Studio");
  await assert.rejects(appTester(App.authentication.test, { authData: { apiKey: "ps_live_bad" } }), /didn't accept that API key/);
});

test("turning a Zap on adds a webhook for every automation's leads; turning it off removes it", async () => {
  const hook = App.triggers.new_lead.operation;
  const subscribed = await appTester(hook.performSubscribe, { authData, targetUrl: "https://hooks.zapier.com/hooks/standard/1/abc" });
  assert.deepEqual(subscribed, { id: "int-1" });
  assert.deepEqual(calls.at(-1).body, { url: "https://hooks.zapier.com/hooks/standard/1/abc", name: "Zapier", all_automations: true });
  await appTester(hook.performUnsubscribe, { authData, subscribeData: { id: "int-1" } });
  assert.equal(`${calls.at(-1).method} ${calls.at(-1).url}`, "DELETE /integrations/int-1");
});

test("a delivery becomes one flat lead, kept only for the chosen automation", async () => {
  const hook = App.triggers.new_lead.operation;
  const [got] = await appTester(hook.perform, { authData, cleanedRequest: lead, inputData: {} });
  assert.deepEqual(got, {
    id: "run-1", created_at: "2026-12-12T15:04:05.000Z", email: "jay@example.com", username: "jay", name: "Jay", platform: "instagram",
    automation_id: "auto-1", automation_name: "Free guide", keywords: "guide, link", account_handle: "maker", comment_text: "GUIDE please", post_id: "p9", test: false,
  });
  // Every field a Zap can pick is in the sample and the labels.
  assert.deepEqual(Object.keys(got).sort(), Object.keys(hook.sample).sort());
  assert.deepEqual(Object.keys(got).sort(), hook.outputFields.map((f) => f.key).sort());
  assert.equal((await appTester(hook.perform, { authData, cleanedRequest: lead, inputData: { automation_id: "auto-1" } })).length, 1);
  assert.equal((await appTester(hook.perform, { authData, cleanedRequest: lead, inputData: { automation_id: "auto-2" } })).length, 0);
  assert.equal((await appTester(hook.perform, { authData, cleanedRequest: { ...lead, lead: {} }, inputData: {} })).length, 0);
});

test("the test step reads recent leads, and the dropdown lists automations", async () => {
  const recent = await appTester(App.triggers.new_lead.operation.performList, { authData, inputData: { automation_id: "auto-1" } });
  assert.equal(recent[0].email, "jay@example.com");
  assert.equal(calls.at(-1).url, "/leads?limit=3&automation_id=auto-1");
  assert.deepEqual(await appTester(App.triggers.automation.operation.perform, { authData }), [{ id: "auto-1", name: "Free guide" }]);
});
