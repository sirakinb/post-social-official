// Sign-in: a Post Social API key, made on the API page in Post Social. It is sent as a Bearer
// token on every request (index.js) and checked with /me, which names the workspace.
const { API_URL } = require("./api");

module.exports = {
  type: "custom",
  fields: [
    {
      key: "apiKey",
      label: "API key",
      type: "password",
      required: true,
      helpText: "In Post Social, open **API** in the sidebar and create a key with full access. It starts with `ps_live_`.",
    },
  ],
  test: async (z) => (await z.request({ url: `${API_URL}/me` })).data,
  connectionLabel: (z, bundle) => bundle.inputData.workspace?.name ?? "Post Social",
};
