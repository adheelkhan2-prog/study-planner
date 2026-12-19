// Starts the API: PORT (default 4000), DB_FILE (default ./data/study-planner.db).
// "Today" for insights, the assistant and quick add follows South African time unless TZ is set
// (cloud hosts run on UTC, two hours behind).
process.env.TZ ||= 'Africa/Johannesburg';
import os from 'node:os';
import { createApp } from './app';
import { jwtSecret } from './auth';
import { openDb } from './db';
import { llmEnabled } from './llm';

const port = Number(process.env.PORT ?? 4000);
const db = openDb(process.env.DB_FILE ?? 'data/study-planner.db');
jwtSecret();
createApp(db).listen(port, '0.0.0.0', () => {
  const lan = Object.values(os.networkInterfaces())
    .flat()
    .filter((i) => i && i.family === 'IPv4' && !i.internal)
    .map((i) => i!.address);
  console.log(`Study Planner API on http://localhost:${port}/api`);
  for (const ip of lan) console.log(`  on your network: http://${ip}:${port}  (use this in the app on a phone)`);
  console.log(`  Android emulator: http://10.0.2.2:${port}`);
  console.log(`  AI engine: ${llmEnabled() ? 'language model + built-in' : 'built-in (set ANTHROPIC_API_KEY to add the language model)'}`);
});
