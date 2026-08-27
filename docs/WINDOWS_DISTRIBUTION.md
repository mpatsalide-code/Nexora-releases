# Windows Distribution

Nexora produces two Windows x64 artifacts:

- An NSIS installer for normal installation, Start Menu integration, and a desktop shortcut.
- A portable executable that runs without installation.

Build and verify both artifacts from macOS or Windows:

```bash
npm run dist:win
```

Build Windows on ARM artifacts separately:

```bash
npm run dist:win:arm64
```

## Signing

Unsigned Windows executables can run, but Microsoft Defender SmartScreen may show an
"unrecognized app" warning. For a public launch, sign the installer and portable
executable with an Authenticode code-signing certificate. Keep certificate files and
passwords outside the repository and provide them to the release environment through
electron-builder's supported signing environment variables.

Windows does not have an Apple notarization equivalent or require a paid developer
account merely to distribute an executable from a website. Code signing is nevertheless
strongly recommended for user trust and progressively better SmartScreen reputation.

### Microsoft Artifact Signing setup

The signed release workflow is `.github/workflows/windows-signed-release.yml`. It uses
Microsoft Artifact Signing through electron-builder and deliberately fails instead of
publishing an unsigned production artifact.

After Microsoft approves the signing identity, configure these GitHub Actions secrets:

- `AZURE_TENANT_ID`: Microsoft Entra tenant ID.
- `AZURE_CLIENT_ID`: application registration client ID.
- `AZURE_CLIENT_SECRET`: application registration secret value.
- `RELEASES_GH_TOKEN`: fine-grained GitHub token with Contents write access to
  `mpatsalide-code/Nexora-releases`.

Configure these GitHub Actions variables:

- `NEXORA_WINDOWS_SIGNING_ENDPOINT`: regional Artifact Signing endpoint.
- `NEXORA_WINDOWS_SIGNING_ACCOUNT`: Artifact Signing account name.
- `NEXORA_WINDOWS_CERTIFICATE_PROFILE`: approved certificate profile name.
- `NEXORA_WINDOWS_PUBLISHER`: exact certificate Common Name shown to users.

The Entra application must have the `Trusted Signing Certificate Profile Signer` role
on the signing account. Run the **Windows signed release** workflow manually first with
publishing disabled. Download its artifact and test it on clean Windows 10 and Windows
11 machines before enabling publication.

Never place signing secrets, certificates, or private keys in this repository.

## Platform Notes

- Native Apple AirPlay pairing remains macOS-only.
- Chromecast and direct network casting remain available where the receiver supports them.
- The Windows package does not include macOS native binaries.
- Test the final installer on a clean Windows 10 and Windows 11 machine before publishing.
