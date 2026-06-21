import streamDeck from "@elgato/streamdeck";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const pluginBinDir = path.dirname(fileURLToPath(import.meta.url));
const SOUNDVOLUMEVIEW = path.resolve(pluginBinDir, "..", "tools", "SoundVolumeView.exe");

const CONFIG_DIR = path.join(process.env.APPDATA ?? os.homedir(), "CharlesTait", "AudioProfileToggle");
const DEVICE_CACHE_PATH = path.join(CONFIG_DIR, "devices.csv");

export type AudioProfileSettings = {
    currentProfile?: "gaming" | "desktop";
    gamingOutputId?: string;
    gamingInputId?: string;
    desktopOutputId?: string;
    desktopInputId?: string;
};

export type AudioDevice = {
    id: string;
    label: string;
    direction: "Render" | "Capture";
};

export const DEFAULTS: Required<Omit<AudioProfileSettings, "currentProfile">> = {
    gamingOutputId: "7.1 Surround Sound\\Device\\Speakers\\Render",
    gamingInputId: "Razer BlackShark V2 X USB\\Device\\Razer headset Mic\\Capture",
    desktopOutputId: "Xiaomi Desktop Speaker-0588\\Device\\Speakers\\Render",
    desktopInputId: "Xiaomi Desktop Speaker-0588\\Device\\Microphone\\Capture"
};

export async function getGlobalProfiles(): Promise<Required<Omit<AudioProfileSettings, "currentProfile">>> {
    const global = await streamDeck.settings.getGlobalSettings<AudioProfileSettings>();
    return { ...DEFAULTS, ...global };
}

export async function saveGlobalProfiles(settings: AudioProfileSettings): Promise<void> {
    const current = await getGlobalProfiles();
    await streamDeck.settings.setGlobalSettings({
        ...current,
        gamingOutputId: settings.gamingOutputId ?? current.gamingOutputId,
        gamingInputId: settings.gamingInputId ?? current.gamingInputId,
        desktopOutputId: settings.desktopOutputId ?? current.desktopOutputId,
        desktopInputId: settings.desktopInputId ?? current.desktopInputId
    });
}

async function effective(settings?: AudioProfileSettings) {
    return { ...(await getGlobalProfiles()), ...(settings ?? {}) };
}

async function runSoundVolumeView(args: string[]): Promise<void> {
    await execFileAsync(SOUNDVOLUMEVIEW, args, {
        windowsHide: true,
        timeout: 8000,
        maxBuffer: 1024 * 1024 * 8
    });
}

export async function refreshDeviceCache(): Promise<void> {
    await fs.mkdir(CONFIG_DIR, { recursive: true });
    await runSoundVolumeView(["/scomma", DEVICE_CACHE_PATH]);
}

export async function setGamingProfile(settings?: AudioProfileSettings): Promise<void> {
    const c = await effective(settings);
    await setProfile(c.gamingOutputId, c.gamingInputId);
}

export async function setDesktopProfile(settings?: AudioProfileSettings): Promise<void> {
    const c = await effective(settings);
    await setProfile(c.desktopOutputId, c.desktopInputId);
}

export async function setProfile(outputId: string, inputId: string): Promise<void> {
    await runSoundVolumeView(["/SetDefault", outputId, "all"]);
    await runSoundVolumeView(["/SetDefault", inputId, "all"]);
}

export async function listAudioDevices(forceRefresh = false): Promise<AudioDevice[]> {
    if (forceRefresh) {
        await refreshDeviceCache();
    } else {
        try {
            await fs.access(DEVICE_CACHE_PATH);
        } catch {
            await refreshDeviceCache();
        }
    }

    const text = await fs.readFile(DEVICE_CACHE_PATH, "utf8");
    const rows = parseCsv(text);

    if (rows.length < 2) return [];

    const header = rows[0];
    const col = (name: string): number => header.indexOf(name);

    const nameCol = col("Name");
    const typeCol = col("Type");
    const directionCol = col("Direction");
    const deviceNameCol = col("Device Name");
    const stateCol = col("Device State");
    const idCol = col("Command-Line Friendly ID");

    return rows.slice(1)
        .map(row => {
            const direction: "Render" | "Capture" =
                get(row, directionCol) === "Capture" ? "Capture" : "Render";

            return {
                id: get(row, idCol),
                label: `${get(row, nameCol)} — ${get(row, deviceNameCol)}`,
                direction,
                type: get(row, typeCol),
                state: get(row, stateCol)
            };
        })
        .filter(d => d.type === "Device")
        .filter(d => d.state === "Active")
        .filter(d => d.id.length > 0)
        .map(d => ({
            id: d.id,
            label: d.label,
            direction: d.direction
        }));
}

function get(row: string[], index: number): string {
    if (index < 0 || index >= row.length) return "";
    return row[index] ?? "";
}

function parseCsv(text: string): string[][] {
    const rows: string[][] = [];
    let row: string[] = [];
    let field = "";
    let inQuotes = false;

    for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        const next = text[i + 1];

        if (ch === "\"") {
            if (inQuotes && next === "\"") {
                field += "\"";
                i++;
            } else {
                inQuotes = !inQuotes;
            }
            continue;
        }

        if (ch === "," && !inQuotes) {
            row.push(field);
            field = "";
            continue;
        }

        if ((ch === "\n" || ch === "\r") && !inQuotes) {
            if (ch === "\r" && next === "\n") i++;
            row.push(field);
            field = "";
            if (row.some(cell => cell.length > 0)) rows.push(row);
            row = [];
            continue;
        }

        field += ch;
    }

    row.push(field);
    if (row.some(cell => cell.length > 0)) rows.push(row);

    return rows;
}