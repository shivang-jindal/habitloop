#!/usr/bin/env node
import { main, processIO } from "./commands.ts";

process.exitCode = main(process.argv.slice(2), processIO());
