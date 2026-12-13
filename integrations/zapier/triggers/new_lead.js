// New Lead: fires when a comment-to-DM automation collects someone's email. Turning the Zap
// on adds a webhook in Post Social that receives every automation's leads; turning it off
// removes that webhook. Choosing an automation keeps only its leads.
const { API_URL, flatten } = require("../api");

const subscribe = async (z, bundle) => {
  const response = await z.request({
    url: `${API_URL}/integrations/webhooks`,
    method: "POST",
    body: { url: bundle.targetUrl, name: "Zapier", all_automations: true },
  });
  // Only the id is kept: Zapier's own address is the secret here, so the signing secret isn't needed.
  return { id: response.data.integration.id };
};

const unsubscribe = async (z, bundle) => {
  await z.request({ url: `${API_URL}/integrations/${bundle.subscribeData.id}`, method: "DELETE", skipThrowForStatus: true });
  return {};
};

const wanted = (bundle, lead) => !bundle.inputData.automation_id || lead.automation_id === bundle.inputData.automation_id;

// One delivery from Post Social.
const perform = async (z, bundle) => [flatten(bundle.cleanedRequest)].filter((lead) => lead.email && wanted(bundle, lead));

// Recent leads, for the test step while a Zap is being set up.
const performList = async (z, bundle) => {
  const response = await z.request({ url: `${API_URL}/leads`, params: { limit: 3, ...(bundle.inputData.automation_id ? { automation_id: bundle.inputData.automation_id } : {}) } });
  return response.data.leads.map(flatten);
};

module.exports = {
  key: "new_lead",
  noun: "Lead",
  display: {
    label: "New Lead",
    description: "Triggers when one of your comment-to-DM automations collects someone's email.",
  },
  operation: {
    type: "hook",
    inputFields: [
      {
        key: "automation_id",
        label: "Automation",
        dynamic: "automation.id.name",
        required: false,
        helpText: "Only leads from this automation. Leave empty for every automation.",
      },
    ],
    performSubscribe: subscribe,
    performUnsubscribe: unsubscribe,
    perform,
    performList,
    sample: {
      id: "0a1b2c3d-1111-4222-8333-444455556666",
      created_at: "2026-12-12T15:04:05.000Z",
      email: "jay@example.com",
      username: "jay",
      name: "Jay Example",
      platform: "instagram",
      automation_id: "9f8e7d6c-1111-4222-8333-444455556666",
      automation_name: "Free guide",
      keywords: "guide",
      account_handle: "your_account",
      comment_text: "GUIDE please",
      post_id: "17900000000000000",
      test: false,
    },
    outputFields: [
      { key: "id", label: "Lead ID" },
      { key: "created_at", label: "Collected at", type: "datetime" },
      { key: "email", label: "Email" },
      { key: "username", label: "Handle" },
      { key: "name", label: "Name" },
      { key: "platform", label: "Platform" },
      { key: "automation_id", label: "Automation ID" },
      { key: "automation_name", label: "Automation" },
      { key: "keywords", label: "Keywords" },
      { key: "account_handle", label: "Your account" },
      { key: "comment_text", label: "Their comment" },
      { key: "post_id", label: "Post ID" },
      { key: "test", label: "Test lead", type: "boolean" },
    ],
  },
};
