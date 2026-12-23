#!/bin/bash
# Builds, signs and uploads the iOS app to TestFlight, then waits for Apple to process it. See docs/native/releasing.md.
#   NUMBER, NOTES                         the build number, and what changed
#   ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY    the App Store Connect key
#   SIGNING_P12, SIGNING_P12_PASSWORD     the Apple Distribution certificate and its key, in base64
set -euo pipefail
cd "$(dirname "$0")/../.."

for name in NUMBER NOTES ASC_KEY_ID ASC_ISSUER_ID ASC_KEY SIGNING_P12 SIGNING_P12_PASSWORD; do
  [ -n "${!name:-}" ] || { echo "::error::$name is not set. See docs/native/releasing.md."; exit 1; }
done

work=$(mktemp -d)
keychain="$work/signing.keychain-db"
password=$(uuidgen)
trap 'security delete-keychain "$keychain" 2>/dev/null || true; rm -rf "$work"' EXIT

# Outside a desktop session the usual keychain is locked, so the certificate gets one of its own.
security create-keychain -p "$password" "$keychain"
security set-keychain-settings -lut 7200 "$keychain"
security unlock-keychain -p "$password" "$keychain"
base64 --decode <<< "$SIGNING_P12" > "$work/signing.p12"
security import "$work/signing.p12" -k "$keychain" -P "$SIGNING_P12_PASSWORD" -T /usr/bin/codesign
rm "$work/signing.p12"
security set-key-partition-list -S apple-tool:,apple: -s -k "$password" "$keychain" > /dev/null
# shellcheck disable=SC2046 # One word for each keychain already in use.
security list-keychains -d user -s "$keychain" $(security list-keychains -d user | tr -d '"')

profiles="$HOME/Library/Developer/Xcode/UserData/Provisioning Profiles"
mkdir -p "$profiles"
node scripts/release/testflight.mjs profile "Signal K App Store" "$profiles"

# The build has no use for these. That keeps them out of its way, not out of reach, so before the app takes a Swift
# package from elsewhere the build has to move to a job without secrets.
env -u ASC_KEY -u SIGNING_P12 -u SIGNING_P12_PASSWORD \
  xcodebuild archive -project ios/SignalK.xcodeproj -scheme SignalK -destination 'generic/platform=iOS' \
  -archivePath "$work/SignalK.xcarchive" CURRENT_PROJECT_VERSION="$NUMBER" NIGHTLY_SIGN_STYLE=Manual \
  NIGHTLY_IDENTITY="Apple Distribution" NIGHTLY_PROFILE="Signal K App Store" -quiet

cat > "$work/export.plist" << 'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>method</key><string>app-store-connect</string>
  <key>destination</key><string>upload</string>
  <key>teamID</key><string>Z59BQLF5VQ</string>
  <key>signingStyle</key><string>manual</string>
  <key>signingCertificate</key><string>Apple Distribution</string>
  <key>provisioningProfiles</key>
  <dict>
    <key>io.openwaters.signalk</key><string>Signal K App Store</string>
  </dict>
  <!-- Otherwise Xcode puts a number of its own in place of the one this build has. -->
  <key>manageAppVersionAndBuildNumber</key><false/>
</dict>
</plist>
PLIST

printf '%s\n' "$ASC_KEY" > "$work/AuthKey.p8"
xcodebuild -exportArchive -archivePath "$work/SignalK.xcarchive" -exportOptionsPlist "$work/export.plist" \
  -exportPath "$work/export" -authenticationKeyPath "$work/AuthKey.p8" -authenticationKeyID "$ASC_KEY_ID" \
  -authenticationKeyIssuerID "$ASC_ISSUER_ID"

node scripts/release/testflight.mjs finish "$NUMBER"
