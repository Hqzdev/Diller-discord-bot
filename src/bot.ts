import { Client, Events, GatewayIntentBits } from 'discord.js';
import { onInteractionCreate } from './events/interactionCreate';

// Re-export definitions for deploy script and other consumers
export { commands, getSlashCommandData } from './commands/definitions';
export type { CommandName } from './commands/definitions';

export const client = new Client({
  intents: [GatewayIntentBits.Guilds],
});

client.on(Events.InteractionCreate, onInteractionCreate);
