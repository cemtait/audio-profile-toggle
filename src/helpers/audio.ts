import streamDeck from "@elgato/streamdeck";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const pluginBinDir = path.dirname(fileURLToPath(import.meta.url));

const SOUNDVOLUMEVIEW = path.resolve(
    pluginBinDir,
    "..",
    "tools",
    "SoundVolumeView.exe"
);

const CONFIG_DIR = path.join(
    process.env.APPDATA ?? os.homedir(),
    "CharlesTait",
    "AudioProfileToggle"
);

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

export type DetectedProfile = "gaming" | "desktop" | "mixed";

export const DEFAULTS: Required<
    Omit<AudioProfileSettings, "currentProfile">
> = {
    gamingOutputId:
        "7.1 Surround Sound\\Device\\Speakers\\Render",

    gamingInputId:
        "Razer BlackShark V2 X USB\\Device\\Razer headset Mic\\Capture",

    desktopOutputId:
        "Xiaomi Desktop Speaker-0588\\Device\\Speakers\\Render",

    desktopInputId:
        "Xiaomi Desktop Speaker-0588\\Device\\Microphone\\Capture"
};

type CsvAudioDevice = {
    id: string;
    name: string;
    deviceName: string;
    direction: "Render" | "Capture";
    type: string;
    state: string;
    isDefault: boolean;
};

async function runSoundVolumeView(args: string[]): Promise<void> {
    await execFileAsync(SOUNDVOLUMEVIEW, args, {
        windowsHide: true,
        timeout: 8000,
        maxBuffer: 1024 * 1024 * 8
    });
}

export async function getGlobalProfiles(): Promise<
    Required<Omit<AudioProfileSettings, "currentProfile">>
> {
    const global =
        await streamDeck.settings.getGlobalSettings<AudioProfileSettings>();

    return {
        ...DEFAULTS,
        ...global
    };
}

export async function saveGlobalProfiles(
    settings: AudioProfileSettings
): Promise<void> {
    const current = await getGlobalProfiles();

    await streamDeck.settings.setGlobalSettings({
        gamingOutputId:
            settings.gamingOutputId ?? current.gamingOutputId,

        gamingInputId:
            settings.gamingInputId ?? current.gamingInputId,

        desktopOutputId:
            settings.desktopOutputId ?? current.desktopOutputId,

        desktopInputId:
            settings.desktopInputId ?? current.desktopInputId
    });
}

export async function setGamingProfile(): Promise<void> {
    const profiles = await getGlobalProfiles();

    await setProfile(
        profiles.gamingOutputId,
        profiles.gamingInputId
    );
}

export async function setDesktopProfile(): Promise<void> {
    const profiles = await getGlobalProfiles();

    await setProfile(
        profiles.desktopOutputId,
        profiles.desktopInputId
    );
}

export async function setProfile(
    outputId: string,
    inputId: string
): Promise<void> {
    await runSoundVolumeView([
        "/SetDefault",
        outputId,
        "all"
    ]);

    await runSoundVolumeView([
        "/SetDefault",
        inputId,
        "all"
    ]);
}

export async function refreshDeviceCache(): Promise<void> {
    await fs.mkdir(CONFIG_DIR, { recursive: true });

    await runSoundVolumeView([
        "/scomma",
        DEVICE_CACHE_PATH
    ]);
}

export async function listAudioDevices(
    forceRefresh = false
): Promise<AudioDevice[]> {
    if (forceRefresh) {
        await refreshDeviceCache();
    } else {
        try {
            await fs.access(DEVICE_CACHE_PATH);
        } catch {
            await refreshDeviceCache();
        }
    }

    const devices = await readDeviceCache();

    return devices
        .filter(device => device.type === "Device")
        .filter(device => device.state === "Active")
        .filter(device => device.id.length > 0)
        .map(device => ({
            id: device.id,
            label: `${device.name} — ${device.deviceName}`,
            direction: device.direction
        }));
}

/**
 * Reads Windows' current default devices and compares them with the two
 * configured profiles.
 */
export async function getCurrentProfile(): Promise<DetectedProfile> {
    /*
     * Refresh the CSV because its Default columns represent the current
     * Windows state. A previously cached CSV is not sufficient here.
     */
    await refreshDeviceCache();

    const [profiles, devices] = await Promise.all([
        getGlobalProfiles(),
        readDeviceCache()
    ]);

    const currentOutput = devices.find(
        device =>
            device.type === "Device" &&
            device.direction === "Render" &&
            device.isDefault
    );

    const currentInput = devices.find(
        device =>
            device.type === "Device" &&
            device.direction === "Capture" &&
            device.isDefault
    );

    const outputId = currentOutput?.id ?? "";
    const inputId = currentInput?.id ?? "";

    if (
        outputId === profiles.gamingOutputId &&
        inputId === profiles.gamingInputId
    ) {
        return "gaming";
    }

    if (
        outputId === profiles.desktopOutputId &&
        inputId === profiles.desktopInputId
    ) {
        return "desktop";
    }

    return "mixed";
}

async function readDeviceCache(): Promise<CsvAudioDevice[]> {
    const text = await fs.readFile(
        DEVICE_CACHE_PATH,
        "utf8"
    );

    const rows = parseCsv(text);

    if (rows.length < 2) {
        return [];
    }

    const header = rows[0];
    const col = (name: string): number =>
        header.indexOf(name);

    const nameCol = col("Name");
    const typeCol = col("Type");
    const directionCol = col("Direction");
    const deviceNameCol = col("Device Name");
    const defaultCol = col("Default");
    const defaultMultimediaCol = col("Default Multimedia");
    const defaultCommunicationsCol =
        col("Default Communications");
    const stateCol = col("Device State");
    const idCol = col("Command-Line Friendly ID");

    return rows.slice(1).map(row => {
        const direction: "Render" | "Capture" =
            get(row, directionCol) === "Capture"
                ? "Capture"
                : "Render";

        const defaultValue = get(row, defaultCol);
        const defaultMultimedia =
            get(row, defaultMultimediaCol);
        const defaultCommunications =
            get(row, defaultCommunicationsCol);

        return {
            id: get(row, idCol),
            name: get(row, nameCol),
            deviceName: get(row, deviceNameCol),
            direction,
            type: get(row, typeCol),
            state: get(row, stateCol),

            isDefault:
                defaultValue.length > 0 ||
                defaultMultimedia.length > 0 ||
                defaultCommunications.length > 0
        };
    });
}

function get(row: string[], index: number): string {
    if (index < 0 || index >= row.length) {
        return "";
    }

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

        if (
            (ch === "\n" || ch === "\r") &&
            !inQuotes
        ) {
            if (ch === "\r" && next === "\n") {
                i++;
            }

            row.push(field);
            field = "";

            if (row.some(cell => cell.length > 0)) {
                rows.push(row);
            }

            row = [];
            continue;
        }

        field += ch;
    }

    row.push(field);

    if (row.some(cell => cell.length > 0)) {
        rows.push(row);
    }

    return rows;
}