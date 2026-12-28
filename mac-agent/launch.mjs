import {writeFileSync,existsSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {homedir} from 'node:os'
import {join} from 'node:path'
import {home,bin} from './config.mjs'
const esc=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const script=fileURLToPath(new URL('agent.mjs',import.meta.url))
// Homebrew sinon installation locale (Mac Intel sans Homebrew).
const brewNode=join(bin,'opt/node@24/bin/node')
const nodeBin=existsSync(brewNode)?brewNode:join(homedir(),'local/node24/bin/node')
writeFileSync(process.argv[2],`<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>Label</key><string>com.wayo.phonefarm.agent</string>
<key>ProgramArguments</key><array><string>${esc(nodeBin)}</string><string>${esc(script)}</string></array>
<key>EnvironmentVariables</key><dict>
<key>WAYO_HOME</key><string>${esc(home)}</string>
<key>WAYO_BREW_PREFIX</key><string>${esc(bin)}</string>
<key>PATH</key><string>${esc(bin)}/bin:/usr/bin:/bin</string></dict>
<key>KeepAlive</key><true/>
<key>ThrottleInterval</key><integer>30</integer>
</dict></plist>`,{flag:'wx',mode:0o600})
