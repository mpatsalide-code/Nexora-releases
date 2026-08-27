const { execFileSync } = require('node:child_process');

if (process.platform !== 'darwin') {
  console.error('Signed macOS releases must be built on macOS.');
  process.exit(1);
}

let identities = '';
try {
  identities = execFileSync('security', ['find-identity', '-v', '-p', 'codesigning'], { encoding: 'utf8' });
} catch (error) {
  identities = String(error.stdout || '');
}

if (!/Developer ID Application:/.test(identities)) {
  console.error('Missing a valid "Developer ID Application" certificate in the macOS keychain.');
  console.error('An Apple Development certificate cannot be used for public website distribution.');
  process.exit(1);
}

const hasAppleIdCredentials = Boolean(
  process.env.APPLE_ID &&
  process.env.APPLE_APP_SPECIFIC_PASSWORD &&
  process.env.APPLE_TEAM_ID,
);
const hasApiKeyCredentials = Boolean(
  process.env.APPLE_API_KEY &&
  process.env.APPLE_API_KEY_ID &&
  process.env.APPLE_API_ISSUER,
);
const hasKeychainProfile = Boolean(
  process.env.APPLE_KEYCHAIN &&
  process.env.APPLE_KEYCHAIN_PROFILE,
);

if (!hasAppleIdCredentials && !hasApiKeyCredentials && !hasKeychainProfile) {
  console.error('Missing Apple notarization credentials.');
  console.error('Configure Apple ID credentials, an App Store Connect API key, or a notarytool keychain profile.');
  process.exit(1);
}

console.log('macOS signing identity and notarization credentials are configured.');
