import { createServer } from 'node:http';
import { createAnniversaryServer, listenForGarden } from './app.js';
import { loadConfig } from './config.js';

const config = loadConfig();
const http = createServer();
// Reserve the port before constructing either world. Both constructors
// persist their initial state, even if a second copy would fail to listen.
let port: number;
try {
  port = await listenForGarden(http, config);
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'EADDRINUSE') throw error;
  const url = `http://localhost:${config.port}/`;
  if (config.dev) {
    const options = { signal: AbortSignal.timeout(2000), redirect: 'error' as const };
    try {
      const health = await fetch(url + 'api/health', options);
      if (health.ok && (await health.json()).ok === true) {
        const home = await fetch(url, options);
        const html = await home.text();
        if (home.ok && html.includes('<title>Chapter 23')) {
          console.log(`The birthday garden is already running. Open ${url}`);
          if (!html.includes('/@vite/client')) console.log('Stop the built game first if you need live development updates.');
          process.exit(0);
        }
      }
    } catch {
      // An occupied port may belong to an unrelated service.
    }
  }
  console.error(`Port ${config.port} is already in use. Stop the other server before starting the garden.`);
  process.exit(1);
}
const server = await createAnniversaryServer(config, http);
console.log(`Your private anniversary garden is running at http://localhost:${port}`);
console.log('Chapter 23 is at /. The original garden is at /anniversary. Remote access requires a character code.');
let stopping = false;
const stop = async () => {
  if (stopping) return;
  stopping = true;
  await server.close();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
