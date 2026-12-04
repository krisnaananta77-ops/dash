#!/usr/bin/env node
// Thin wrapper: same validator as `cli.js validate`.
import { main } from './cli.js';

process.exitCode = await main(['validate', ...process.argv.slice(2)]);
