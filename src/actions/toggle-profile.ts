import streamDeck, { action, KeyDownEvent, SingletonAction, WillAppearEvent } from "@elgato/streamdeck";
import {
    AudioProfileSettings,
    getGlobalProfiles,
    listAudioDevices,
    saveGlobalProfiles,
    setDesktopProfile,
    setGamingProfile
} from "../helpers/audio";

type KeyActionWithState = {
    setState(state: number): Promise<void>;
};

@action({ UUID: "com.charles-tait.audio-profile-toggle.toggle" })
export class ToggleProfile extends SingletonAction<AudioProfileSettings> {
    override async onWillAppear(ev: WillAppearEvent<AudioProfileSettings>): Promise<void> {
        const profile = ev.payload.settings.currentProfile ?? "gaming";
        await (ev.action as unknown as KeyActionWithState).setState(profile === "gaming" ? 0 : 1);
    }

    override async onKeyDown(ev: KeyDownEvent<AudioProfileSettings>): Promise<void> {
        const settings = ev.payload.settings;
        const current = settings.currentProfile ?? "gaming";
        const next = current === "gaming" ? "desktop" : "gaming";

        try {
            if (next === "gaming") {
                await setGamingProfile();
                settings.currentProfile = "gaming";
                await (ev.action as unknown as KeyActionWithState).setState(0);
            } else {
                await setDesktopProfile();
                settings.currentProfile = "desktop";
                await (ev.action as unknown as KeyActionWithState).setState(1);
            }

            await ev.action.setSettings(settings);
        } catch (err) {
            await ev.action.showAlert();
            throw err;
        }
    }

    override async onSendToPlugin(ev: any): Promise<void> {
        await handlePropertyInspectorMessage(ev);
    }
}

@action({ UUID: "com.charles-tait.audio-profile-toggle.set-gaming" })
export class SetGamingProfile extends SingletonAction<AudioProfileSettings> {
    override async onWillAppear(ev: WillAppearEvent<AudioProfileSettings>): Promise<void> {
        await (ev.action as unknown as KeyActionWithState).setState(0);
    }

    override async onKeyDown(ev: KeyDownEvent<AudioProfileSettings>): Promise<void> {
        try {
            await setGamingProfile();
            await ev.action.showOk();
        } catch (err) {
            await ev.action.showAlert();
            throw err;
        }
    }
}

@action({ UUID: "com.charles-tait.audio-profile-toggle.set-desktop" })
export class SetDesktopProfile extends SingletonAction<AudioProfileSettings> {
    override async onWillAppear(ev: WillAppearEvent<AudioProfileSettings>): Promise<void> {
        await (ev.action as unknown as KeyActionWithState).setState(0);
    }

    override async onKeyDown(ev: KeyDownEvent<AudioProfileSettings>): Promise<void> {
        try {
            await setDesktopProfile();
            await ev.action.showOk();
        } catch (err) {
            await ev.action.showAlert();
            throw err;
        }
    }
}

async function handlePropertyInspectorMessage(ev: any): Promise<void> {
    const payload = ev.payload ?? {};

    if (payload.event === "saveProfiles") {
        await saveGlobalProfiles(payload.settings ?? {});
        await streamDeck.ui.sendToPropertyInspector({
            event: "saveProfiles",
            ok: true
        });
        return;
    }

    if (payload.event !== "getDeviceList") {
        return;
    }

    try {
        const [devices, globalProfiles] = await Promise.all([
            listAudioDevices(payload.forceRefresh === true),
            getGlobalProfiles()
        ]);

        await streamDeck.ui.sendToPropertyInspector({
            event: "getDeviceList",
            outputDevices: devices.filter(d => d.direction === "Render"),
            inputDevices: devices.filter(d => d.direction === "Capture"),
            settings: globalProfiles
        });
    } catch (err) {
        await streamDeck.ui.sendToPropertyInspector({
            event: "getDeviceList",
            error: err instanceof Error ? err.message : String(err),
            outputDevices: [],
            inputDevices: []
        });
    }
}