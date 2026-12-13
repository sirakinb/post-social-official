// Post Social on Zapier. One trigger, New Lead: the emails comment-to-DM automations collect,
// so a Zap can add them to any tool. Built with Zapier's platform (`zapier push` from this
// folder; see README.md).
const { version: platformVersion } = require("zapier-platform-core");
const { version } = require("./package.json");
const authentication = require("./authentication");
const automation = require("./triggers/automation");
const newLead = require("./triggers/new_lead");

// Every request carries the person's API key.
const addKey = (request, z, bundle) => {
  if (bundle.authData.apiKey) request.headers.Authorization = `Bearer ${bundle.authData.apiKey}`;
  return request;
};

// Post Social's own words for what went wrong, instead of a bare status code.
const explain = (response, z) => {
  if (response.status === 401) throw new z.errors.Error("Post Social didn't accept that API key. Create a new one on the API page in Post Social.", "AuthenticationError", 401);
  if (response.status >= 400) {
    const message = response.json?.error?.message;
    if (message) throw new z.errors.Error(message, "PostSocialError", response.status);
  }
  return response;
};

module.exports = {
  version,
  platformVersion,
  authentication,
  beforeRequest: [addKey],
  afterResponse: [explain],
  triggers: { [newLead.key]: newLead, [automation.key]: automation },
};
