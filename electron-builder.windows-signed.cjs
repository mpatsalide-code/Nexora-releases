const packageJson = require('./package.json');
const process = require('node:process');

const requiredSettings = {
  NEXORA_WINDOWS_SIGNING_ENDPOINT: process.env.NEXORA_WINDOWS_SIGNING_ENDPOINT,
  NEXORA_WINDOWS_SIGNING_ACCOUNT: process.env.NEXORA_WINDOWS_SIGNING_ACCOUNT,
  NEXORA_WINDOWS_CERTIFICATE_PROFILE: process.env.NEXORA_WINDOWS_CERTIFICATE_PROFILE,
  NEXORA_WINDOWS_PUBLISHER: process.env.NEXORA_WINDOWS_PUBLISHER,
};

const missingSettings = Object.entries(requiredSettings)
  .filter(([, value]) => !value)
  .map(([name]) => name);

if (missingSettings.length > 0) {
  throw new Error(`Missing Windows signing settings: ${missingSettings.join(', ')}`);
}

module.exports = {
  ...packageJson.build,
  forceCodeSigning: true,
  win: {
    ...packageJson.build.win,
    azureSignOptions: {
      endpoint: requiredSettings.NEXORA_WINDOWS_SIGNING_ENDPOINT,
      codeSigningAccountName: requiredSettings.NEXORA_WINDOWS_SIGNING_ACCOUNT,
      certificateProfileName: requiredSettings.NEXORA_WINDOWS_CERTIFICATE_PROFILE,
      publisherName: requiredSettings.NEXORA_WINDOWS_PUBLISHER,
      fileDigest: 'SHA256',
      timestampDigest: 'SHA256',
      timestampRfc3161: 'http://timestamp.acs.microsoft.com',
    },
  },
};
