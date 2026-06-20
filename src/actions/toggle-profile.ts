import { action, KeyDownEvent, SingletonAction, WillAppearEvent } from "@elgato/streamdeck";
import { setDesktopProfile, setGamingProfile } from "../helpers/audio";

type ToggleSettings = {
    currentProfile?: "gaming" | "desktop";
};

type KeyActionWithState = {
    setState(state: number): Promise<void>;
};

@action({ UUID: "com.charles-tait.audio-profile-toggle.toggle" })
export class ToggleProfile extends SingletonAction<ToggleSettings> {
    override async onWillAppear(ev: WillAppearEvent<ToggleSettings>): Promise<void> {
        const profile = ev.payload.settings.currentProfile ?? "gaming";
        await (ev.action as unknown as KeyActionWithState).setState(profile === "gaming" ? 0 : 1);
    }

    override async onKeyDown(ev: KeyDownEvent<ToggleSettings>): Promise<void> {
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
}