import streamDeck from "@elgato/streamdeck";

import {
    SetDesktopProfile,
    SetGamingProfile,
    ToggleProfile
} from "./actions/toggle-profile";

streamDeck.logger.setLevel("trace");

streamDeck.actions.registerAction(new ToggleProfile());
streamDeck.actions.registerAction(new SetGamingProfile());
streamDeck.actions.registerAction(new SetDesktopProfile());

streamDeck.connect();