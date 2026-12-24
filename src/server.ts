import express from 'express';
import { createServer } from 'node:http';
import { createAnniversaryServer } from '../server/app.js';
import { loadConfig } from '../server/config.js';

const config = { ...loadConfig(), dev: false };
const app = express();
const http = createServer();

await createAnniversaryServer(config, http, app);

export default http;
