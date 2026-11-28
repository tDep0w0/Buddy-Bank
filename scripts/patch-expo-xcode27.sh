#!/usr/bin/env bash
# Expo SDK 54's CLI looks for an app named "Simulator". Xcode 27 replaced it
# with "DeviceHub.app", so `expo start --ios` fails with SIMULATOR_APP.
# This script applies a local, idempotent shim to the project's CLI copy.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CLI_SRC="$ROOT/frontend/node_modules/expo/node_modules/@expo/cli/build/src"

if [[ ! -d "$CLI_SRC" ]]; then
  echo "Expo CLI not found at $CLI_SRC" >&2
  echo "Run first: cd frontend && npm ci" >&2
  exit 1
fi

python3 - "$CLI_SRC" <<'PY'
import pathlib
import sys

root = pathlib.Path(sys.argv[1])


def patch(rel_path, replacements):
    path = root / rel_path
    if not path.exists():
        raise SystemExit(f"Unsupported Expo CLI layout: missing {path}")

    text = path.read_text()
    changed = False
    for old, new in replacements:
        if old in text:
            text = text.replace(old, new, 1)
            changed = True
        elif new in text:
            continue
        else:
            raise SystemExit(
                f"Unexpected content in {path}; this Expo CLI version may need a new shim"
            )

    if changed:
        backup = path.with_suffix(path.suffix + ".bak-xcode27")
        if not backup.exists():
            backup.write_text(path.read_text())
        path.write_text(text)
        print(f"patched   {rel_path}")
    else:
        print(f"unchanged {rel_path} (already patched)")


patch(
    "start/doctor/apple/SimulatorAppPrerequisite.js",
    [
        (
            '''async function getSimulatorAppIdViaAppleScriptAsync() {
    try {
        return (await (0, _osascript().execAsync)('id of app "Simulator"')).trim();
    } catch  {
    // This error may occur in CI where the user intends to install just the simulators but no
    // Xcode, or when Simulator.app is not registered in LaunchServices (e.g. Xcode on an
    // external or renamed volume).
    }
    return null;
}''',
            '''async function getSimulatorAppIdViaAppleScriptAsync() {
    // Xcode 27 replaced Simulator.app with DeviceHub.app.
    for (const appName of ['Simulator', 'DeviceHub']) {
        try {
            return (await (0, _osascript().execAsync)(`id of app "${appName}"`)).trim();
        } catch  {
        // Try the next known simulator host app.
        }
    }
    return null;
}''',
        ),
        (
            "        if (result !== 'com.apple.iphonesimulator' && result !== 'com.apple.CoreSimulator.SimulatorTrampoline') {",
            "        if (result !== 'com.apple.iphonesimulator' && result !== 'com.apple.CoreSimulator.SimulatorTrampoline' && result !== 'com.apple.dt.Devices') {",
        ),
    ],
)

patch(
    "start/platforms/ios/ensureSimulatorAppRunning.js",
    [
        (
            '''async function isSimulatorAppRunningAsync() {
    try {
        const zeroMeansNo = (await _osascript().execAsync('tell app "System Events" to count processes whose name is "Simulator"')).trim();
        if (zeroMeansNo === '0') {
            return false;
        }
    } catch (error) {
        if (error.message.includes('Application isn’t running')) {
            return false;
        }
        throw error;
    }
    return true;
}
async function openSimulatorAppAsync(device) {
    const args = [
        '-a',
        'Simulator'
    ];''',
            '''async function isSimulatorAppRunningAsync() {
    try {
        const simulatorCount = (await _osascript().execAsync('tell app "System Events" to count processes whose name is "Simulator"')).trim();
        const deviceHubCount = (await _osascript().execAsync('tell app "System Events" to count processes whose name is "DeviceHub"')).trim();
        if (simulatorCount === '0' && deviceHubCount === '0') {
            return false;
        }
    } catch (error) {
        if (error.message.includes('Application isn’t running')) {
            return false;
        }
        throw error;
    }
    return true;
}
async function openSimulatorAppAsync(device) {
    const args = [
        '-a',
        'DeviceHub'
    ];''',
        ),
    ],
)

patch(
    "start/platforms/ios/AppleDeviceManager.js",
    [
        (
            '        await _osascript().execAsync(`tell application "Simulator" to activate`);',
            '        await _osascript().execAsync(`tell application "DeviceHub" to activate`);',
        ),
    ],
)
PY

echo "Xcode 27 / DeviceHub shim ready."
