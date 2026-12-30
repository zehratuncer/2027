const fs = require('fs');
const path = require('path');
const { spawn, execFileSync } = require('child_process');
const electronPath = require('electron');

const rootDir = path.resolve(__dirname, '..');
const trackerExe = path.join(rootDir, 'tracker', 'bin', 'Release', 'net10.0-windows', 'WindowTracker.exe');
const trackerProj = path.join(rootDir, 'tracker', 'WindowTracker.csproj');

if (!fs.existsSync(trackerExe) && fs.existsSync(trackerProj)) {
  console.log('[2027] WindowTracker ilk kez derleniyor...');
  execFileSync('dotnet', ['build', trackerProj, '-c', 'Release', '--nologo'], {
    cwd: rootDir,
    stdio: 'inherit'
  });
}

const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;

const child = spawn(electronPath, ['.'], {
  cwd: rootDir,
  env,
  stdio: 'inherit'
});

child.on('close', (code) => {
  process.exit(code ?? 0);
});
