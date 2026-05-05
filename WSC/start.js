#!/usr/bin/env node

// This wrapper ensures electron's require hook is properly set up
const electronPath = require('electron');
const { spawn } = require('child_process');
const path = require('path');

const args = [path.join(__dirname, 'dist', 'main.js')];
const proc = spawn(electronPath, args, {
  stdio: 'inherit',
  detached: false
});

proc.on('exit', (code) => {
  process.exit(code);
});
