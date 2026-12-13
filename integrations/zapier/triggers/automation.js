// Hidden: fills the Automation dropdown on New Lead with the workspace's automations.
const { API_URL } = require("../api");

module.exports = {
  key: "automation",
  noun: "Automation",
  display: { label: "List Automations", description: "Lists your comment-to-DM automations.", hidden: true },
  operation: {
    type: "polling",
    perform: async (z) => ((await z.request({ url: `${API_URL}/automations` })).data.automations ?? []).map((a) => ({ id: a.id, name: a.name })),
    sample: { id: "9f8e7d6c-1111-4222-8333-444455556666", name: "Free guide" },
  },
};
