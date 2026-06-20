import { execFile } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const pluginBinDir = path.dirname(fileURLToPath(import.meta.url));
const SOUNDVOLUMEVIEW = path.resolve(pluginBinDir, "..", "tools", "SoundVolumeView.exe");

export async function setGamingProfile(): Promise<void> {
    await execFileAsync(SOUNDVOLUMEVIEW, ["/SetDefault", "7.1 Surround Sound\\Device\\Speakers\\Render", "all"], { windowsHide: true });
    await execFileAsync(SOUNDVOLUMEVIEW, ["/SetDefault", "Razer BlackShark V2 X USB\\Device\\Razer headset Mic\\Capture", "all"], { windowsHide: true });
}

export async function setDesktopProfile(): Promise<void> {
    await execFileAsync(SOUNDVOLUMEVIEW, ["/SetDefault", "Xiaomi Desktop Speaker-0588\\Device\\Speakers\\Render", "all"], { windowsHide: true });
    await execFileAsync(SOUNDVOLUMEVIEW, ["/SetDefault", "Xiaomi Desktop Speaker-0588\\Device\\Microphone\\Capture", "all"], { windowsHide: true });
}