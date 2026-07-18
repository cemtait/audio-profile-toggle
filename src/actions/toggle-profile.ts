import streamDeck, {
    action,
    KeyDownEvent,
    SingletonAction,
    WillAppearEvent,
    WillDisappearEvent
} from "@elgato/streamdeck";

import {
    AudioProfileSettings,
    getCurrentProfile,
    getGlobalProfiles,
    listAudioDevices,
    saveGlobalProfiles,
    setDesktopProfile,
    setGamingProfile
} from "../helpers/audio";

type KeyActionWithState = {
    setState(state: number): Promise<void>;
};

type VisibleToggle = {
    action: KeyActionWithState;
};

@action({
    UUID: "com.charles-tait.audio-profile-toggle.toggle"
})
export class ToggleProfile extends SingletonAction<AudioProfileSettings> {
    private readonly visibleActions =
        new Map<string, VisibleToggle>();

    private refreshTimer?: NodeJS.Timeout;
    private refreshRunning = false;

    override async onWillAppear(
        ev: WillAppearEvent<AudioProfileSettings>
    ): Promise<void> {
        /*
         * The context identifies this particular copy of the action while
         * Stream Deck is running.
         */
        this.visibleActions.set(ev.action.id, {
            action: ev.action as unknown as KeyActionWithState
        });

        this.startRefreshTimer();

        await this.refreshVisibleActions();
    }

    override onWillDisappear(
        ev: WillDisappearEvent<AudioProfileSettings>
    ): void {
        this.visibleActions.delete(ev.action.id);

        if (
            this.visibleActions.size === 0 &&
            this.refreshTimer
        ) {
            clearInterval(this.refreshTimer);
            this.refreshTimer = undefined;
        }
    }

    override async onKeyDown(
        ev: KeyDownEvent<AudioProfileSettings>
    ): Promise<void> {
        try {
            const current = await getCurrentProfile();

            /*
             * A mixed/unknown setup goes to Gaming on press. A known Gaming
             * setup goes to Desktop.
             */
            if (current === "gaming") {
                await setDesktopProfile();
            } else {
                await setGamingProfile();
            }

            /*
             * Give Windows a moment to update its default-device state before
             * re-reading it.
             */
            await sleep(250);
            await this.refreshVisibleActions();
        } catch (err) {
            await ev.action.showAlert();
            streamDeck.logger.error(
                `Toggle failed: ${formatError(err)}`
            );
        }
    }

    override async onSendToPlugin(ev: any): Promise<void> {
        await handlePropertyInspectorMessage(ev);
    }

    private startRefreshTimer(): void {
        if (this.refreshTimer) {
            return;
        }

        this.refreshTimer = setInterval(() => {
            void this.refreshVisibleActions();
        }, 2000);
    }

    private async refreshVisibleActions(): Promise<void> {
        if (
            this.refreshRunning ||
            this.visibleActions.size === 0
        ) {
            return;
        }

        this.refreshRunning = true;

        try {
            const profile = await getCurrentProfile();
            const state = profileToState(profile);

            await Promise.all(
                [...this.visibleActions.values()].map(
                    visible =>
                        visible.action.setState(state)
                )
            );
        } catch (err) {
            /*
             * A failed background refresh should be logged, but it should not
             * crash the plugin or put an alert on the key every two seconds.
             */
            streamDeck.logger.error(
                `State refresh failed: ${formatError(err)}`
            );
        } finally {
            this.refreshRunning = false;
        }
    }
}

@action({
    UUID:
        "com.charles-tait.audio-profile-toggle.set-gaming"
})
export class SetGamingProfile extends SingletonAction<AudioProfileSettings> {
    override async onWillAppear(
        ev: WillAppearEvent<AudioProfileSettings>
    ): Promise<void> {
        await (
            ev.action as unknown as KeyActionWithState
        ).setState(0);
    }

    override async onKeyDown(
        ev: KeyDownEvent<AudioProfileSettings>
    ): Promise<void> {
        try {
            await setGamingProfile();
            await ev.action.showOk();
        } catch (err) {
            await ev.action.showAlert();

            streamDeck.logger.error(
                `Set Gaming failed: ${formatError(err)}`
            );
        }
    }
}

@action({
    UUID:
        "com.charles-tait.audio-profile-toggle.set-desktop"
})
export class SetDesktopProfile extends SingletonAction<AudioProfileSettings> {
    override async onWillAppear(
        ev: WillAppearEvent<AudioProfileSettings>
    ): Promise<void> {
        await (
            ev.action as unknown as KeyActionWithState
        ).setState(0);
    }

    override async onKeyDown(
        ev: KeyDownEvent<AudioProfileSettings>
    ): Promise<void> {
        try {
            await setDesktopProfile();
            await ev.action.showOk();
        } catch (err) {
            await ev.action.showAlert();

            streamDeck.logger.error(
                `Set Desktop failed: ${formatError(err)}`
            );
        }
    }
}

async function handlePropertyInspectorMessage(
    ev: any
): Promise<void> {
    const payload = ev.payload ?? {};

    if (payload.event === "saveProfiles") {
        await saveGlobalProfiles(
            payload.settings ?? {}
        );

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
        const [devices, globalProfiles] =
            await Promise.all([
                listAudioDevices(
                    payload.forceRefresh === true
                ),
                getGlobalProfiles()
            ]);

        await streamDeck.ui.sendToPropertyInspector({
            event: "getDeviceList",

            outputDevices: devices.filter(
                device =>
                    device.direction === "Render"
            ),

            inputDevices: devices.filter(
                device =>
                    device.direction === "Capture"
            ),

            settings: globalProfiles
        });
    } catch (err) {
        await streamDeck.ui.sendToPropertyInspector({
            event: "getDeviceList",
            error: formatError(err),
            outputDevices: [],
            inputDevices: []
        });
    }
}

function profileToState(
    profile: "gaming" | "desktop" | "mixed"
): number {
    if (profile === "gaming") {
        return 0;
    }

    if (profile === "desktop") {
        return 1;
    }

    return 2;
}

function sleep(ms: number): Promise<void> {
    return new Promise(resolve =>
        setTimeout(resolve, ms)
    );
}

function formatError(err: unknown): string {
    return err instanceof Error
        ? err.message
        : String(err);
}