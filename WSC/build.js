#!/usr/bin/env node
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const baseDir = 'C:\\Users\\Danuselli\\Documents\\WSCH\\WSC';
process.chdir(baseDir);

console.log('🔨 Starting build process...\n');

try {
  // Step 1: TypeScript compilation
  console.log('1️⃣  Compiling TypeScript...');
  execSync('tsc', { stdio: 'inherit' });
  console.log('✓ TypeScript compiled\n');

  // Step 2: Copy renderer
  console.log('2️⃣  Copying renderer files...');
  execSync('node scripts/copy-renderer.mjs', { stdio: 'inherit' });
  console.log('✓ Renderer files copied\n');

  // Step 3: Verify
  console.log('3️⃣  Verifying build...');
  const files = [
    'dist/main.js',
    'dist/preload.js',
    'dist/renderer/index.html',
    'dist/renderer/renderer.js'
  ];

  let allExist = true;
  for (const file of files) {
    if (fs.existsSync(file)) {
      console.log(`   ✓ ${file}`);
    } else {
      console.log(`   ✗ ${file} - MISSING!`);
      allExist = false;
    }
  }

  if (allExist) {
    console.log('\n✅ Build successful! All files present.\n');
    console.log('Next steps:');
    console.log('  npm run electron');
  } else {
    console.log('\n❌ Build incomplete - some files missing.');
  }

} catch (error) {
  console.error('\n❌ Build failed:', error.message);
  process.exit(1);
}
