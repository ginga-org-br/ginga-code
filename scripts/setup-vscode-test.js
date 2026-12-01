const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

function expandHome(p) {
    if (!p) return p;
    if (p === '~') return os.homedir();
    if (p.startsWith('~/') || p.startsWith('~\\')) {
        return path.join(os.homedir(), p.slice(2));
    }
    return p;
}

function spawnCode(cmd, args, options = {}) {
    if (process.platform === 'win32') {
        const quote = (s) => '"' + String(s).replace(/"/g, '""') + '"';
        const cmdLine = '"' + [cmd, ...args].map(quote).join(' ') + '"';
        return cp.spawnSync(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', cmdLine], {
            ...options,
            windowsVerbatimArguments: true
        });
    }
    return cp.spawnSync(cmd, args, options);
}

function resolveCodeExecutable() {
    if (process.env.CODE_CMD && fs.existsSync(process.env.CODE_CMD)) {
        return process.env.CODE_CMD;
    }

    const candidates = [];
    if (process.platform === 'win32') {
        if (process.env.LOCALAPPDATA) {
            candidates.push(path.join(process.env.LOCALAPPDATA, 'Programs', 'Microsoft VS Code', 'bin', 'code.cmd'));
        }
        if (process.env.ProgramFiles) {
            candidates.push(path.join(process.env.ProgramFiles, 'Microsoft VS Code', 'bin', 'code.cmd'));
        }
        if (process.env['ProgramFiles(x86)']) {
            candidates.push(path.join(process.env['ProgramFiles(x86)'], 'Microsoft VS Code', 'bin', 'code.cmd'));
        }
    } else if (process.platform === 'darwin') {
        candidates.push('/Applications/Visual Studio Code.app/Contents/Resources/app/bin/code');
        candidates.push('/opt/homebrew/bin/code');
        candidates.push('/usr/local/bin/code');
    } else {
        candidates.push('/usr/bin/code');
        candidates.push('/usr/share/code/bin/code');
        candidates.push('/usr/local/bin/code');
        candidates.push('/snap/bin/code');
    }

    const found = candidates.find(c => fs.existsSync(c));
    return found || process.env.CODE_CMD || 'code';
}

function findVsixFile(rootDir = '.') {
    const pkgPath = path.join(rootDir, 'package.json');
    if (fs.existsSync(pkgPath)) {
        try {
            const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
            if (pkg.name && pkg.version) {
                const expectedPath = path.join(rootDir, `${pkg.name}-${pkg.version}.vsix`);
                if (fs.existsSync(expectedPath)) {
                    return expectedPath;
                }
            }
        } catch (_) {}
    }

    const vsix = fs.readdirSync(rootDir).find(f => f.endsWith('.vsix'));
    return vsix ? path.join(rootDir, vsix) : undefined;
}

function findGingafExecutable(gingafDir, platform = process.platform) {
    const isWin = platform === 'win32';
    const exeName = isWin ? 'gingaf.exe' : 'gingaf';

    const candidates = [];
    if (platform === 'win32') {
        candidates.push(
            path.join(gingafDir, 'build', 'windows', 'x64', 'runner', 'Release', 'gingaf.exe'),
            path.join(gingafDir, 'build', 'windows', 'arm64', 'runner', 'Release', 'gingaf.exe')
        );
    } else if (platform === 'darwin') {
        candidates.push(
            path.join(gingafDir, 'build', 'macos', 'Build', 'Products', 'Release', 'gingaf.app', 'Contents', 'MacOS', 'gingaf')
        );
    } else {
        candidates.push(
            path.join(gingafDir, 'build', 'linux', 'x64', 'release', 'bundle', 'gingaf'),
            path.join(gingafDir, 'build', 'linux', 'arm64', 'release', 'bundle', 'gingaf')
        );
    }

    candidates.push(
        path.join(gingafDir, 'build', exeName),
        path.join(gingafDir, 'bin', exeName),
        path.join(gingafDir, exeName)
    );

    return candidates.find(p => fs.existsSync(p));
}

function updateSettingsFile(targetPath, effectiveExe) {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    let settings = {};
    if (fs.existsSync(targetPath)) {
        try {
            settings = JSON.parse(fs.readFileSync(targetPath, 'utf8'));
        } catch (_) {}
    }
    if (effectiveExe) {
        settings['ginga.executablePath'] = effectiveExe;
    }
    settings['security.workspace.trust.enabled'] = false;
    settings['security.workspace.trust.startupPrompt'] = 'never';
    settings['security.workspace.trust.emptyWindow'] = 'open';
    settings['window.newWindowDimensions'] = 'maximized';
    settings['chat.disableAIFeatures'] = true;
    settings['chat.agent.enabled'] = false;
    settings['workbench.startupEditor'] = 'none';
    settings['workbench.welcomePage.walkthroughs.openOnInstall'] = false;
    settings['workbench.secondarySideBar.defaultVisibility'] = 'hidden';
    settings['workbench.tips.enabled'] = false;
    settings['github.gitAuthentication'] = false;
    settings['git.terminalAuthentication'] = false;
    settings['git.autofetch'] = false;
    settings['extensions.ignoreRecommendations'] = true;
    settings['telemetry.telemetryLevel'] = 'off';
    settings['update.showReleaseNotes'] = false;
    fs.writeFileSync(targetPath, JSON.stringify(settings, null, 2));
}

function main() {
    const codeCmd = resolveCodeExecutable();
    const vsixPath = findVsixFile(process.cwd());
    if (!vsixPath) {
        console.error('No .vsix package found. Run "make build" first.');
        process.exit(1);
    }

    const userDataDir = path.resolve('.vscode-test', 'user');
    const userDir = path.join(userDataDir, 'User');
    const testExtDir = path.resolve('.vscode-test', 'exts');

    fs.rmSync(testExtDir, { recursive: true, force: true });
    fs.mkdirSync(testExtDir, { recursive: true });

    const installRes = spawnCode(codeCmd, [
        '--user-data-dir=' + userDataDir,
        '--extensions-dir=' + testExtDir,
        '--install-extension',
        path.resolve(vsixPath),
        '--force'
    ], {
        stdio: 'inherit'
    });
    if (installRes.error || installRes.status !== 0) {
        console.error('Failed to install extension into isolated VS Code profile.');
        if (installRes.error) {
            console.error(installRes.error.message || installRes.error);
        }
        process.exit(installRes.status || 1);
    }

    const rawGingafDir = process.env.GINGA_CODE_GINGAF || '../gingaf';
    const gingafDir = path.resolve(expandHome(rawGingafDir));
    const foundExe = findGingafExecutable(gingafDir);

    updateSettingsFile(path.join(userDir, 'settings.json'), foundExe);

    const storageDir = path.join(userDir, 'globalStorage', 'ginga-org-br.ginga-code');
    fs.rmSync(storageDir, { recursive: true, force: true });
    fs.rmSync(path.join(userDir, 'globalStorage', 'state.vscdb'), { force: true });
    fs.rmSync(path.join(userDir, 'globalStorage', 'state.vscdb.backup'), { force: true });

    if (foundExe) {
        console.log('Configured ginga.executablePath to: ' + foundExe);
    }

    const rawTargetFolder = process.env.GINGA_CODE_STARTUP_FOLDER || (process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'examples');
    const resolvedTarget = path.resolve(expandHome(rawTargetFolder));

    if (!process.argv.includes('--no-launch') && !process.env.GINGA_SETUP_ONLY) {
        const launchArgs = [
            '--new-window',
            '--sync',
            'off',
            '--user-data-dir=' + userDataDir,
            '--extensions-dir=' + testExtDir,
            resolvedTarget
        ];

        const res = spawnCode(codeCmd, launchArgs, {
            stdio: 'inherit'
        });
        if (res.error) {
            console.error('Failed to launch VS Code:', res.error.message || res.error);
            if (res.error.code === 'ENOENT') {
                console.error('Hint: VS Code is not installed or not in PATH.');
                console.error('Run the host dependencies installation script for your platform:');
                console.error('  - Linux:   bash scripts/install-host-deps-ubuntu.sh');
                console.error('  - macOS:   bash scripts/install-host-deps-macos.sh');
                console.error('  - Windows: powershell -ExecutionPolicy Bypass -File scripts/install-host-deps-windows.ps1');
            }
            process.exit(1);
        }
        process.exit(res.status || 0);
    }
}

if (require.main === module) {
    main();
}

module.exports = {
    expandHome,
    spawnCode,
    resolveCodeExecutable,
    findVsixFile,
    findGingafExecutable,
    updateSettingsFile,
    main
};
