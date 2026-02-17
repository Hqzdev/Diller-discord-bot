import { client } from './bot';
import { ENV } from './config/env';
import { setLogClient } from './services/logs';
import { startEventScheduler } from './services/events';

async function main() {
  setLogClient(client);
  await client.login(ENV.BOT_TOKEN);
  console.log('Bot logged in.');

  startEventScheduler(client);
}

main().catch((err) => {
  console.error('Fatal error', err);
  process.exit(1);
});

