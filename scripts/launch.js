const fs = require('fs');
const path = require('path');
const { spawn, execFileSync } = require('child_process');
const electronPath = require('electron');

const rootDir = path.resolve(__dirname, '..');
const trackerExe = path.join(rootDir, 'tracker', 'bin', 'Release', 'net10.0-windows', 'WindowTracker.exe');
const publishedTrackerExe = path.join(rootDir, 'tracker', 'publish', 'win-x64', 'WindowTracker.exe');
const trackerProj = path.join(rootDir, 'tracker', 'WindowTracker.csproj');

if (!fs.existsSync(trackerExe) && !fs.existsSync(publishedTrackerExe) && fs.existsSync(trackerProj)) {
  console.log('[2027] WindowTracker ilk kez derleniyor...');
  try {
    execFileSync('dotnet', ['build', trackerProj, '-c', 'Release', '--nologo'], {
      cwd: rootDir,
      stdio: 'inherit'
    });
  } catch (err) {
    console.warn('\n[2027] Uyarı: WindowTracker derlenemedi (bu bilgisayarda .NET 10 SDK kurulu olmayabilir).');
    console.warn('[2027] Uygulama yine de başlatılacak, ancak pencere/simge üstü kar takibi için .NET 10 SDK kurmanız veya GitHub Releases üzerinden hazır .exe sürümünü kullanmanız gerekir.\n');
  }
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
