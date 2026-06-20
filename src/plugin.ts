import streamDeck from "@elgato/streamdeck";

import { ToggleProfile } from "./actions/toggle-profile";

streamDeck.logger.setLevel("trace");

streamDeck.actions.registerAction(new ToggleProfile());

streamDeck.connect();