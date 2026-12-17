// Extends app.json. google-services.json is kept out of git, so EAS builds get it from the
// GOOGLE_SERVICES_JSON file environment variable; local builds use the copy in this folder.
module.exports = ({ config }) => ({
  ...config,
  android: {
    ...config.android,
    googleServicesFile: process.env.GOOGLE_SERVICES_JSON ?? "./google-services.json",
  },
});
