# iPhone support — setup notes (work in progress)

Status: **blocked — device locks due to Screen Time limit** (kid phone). Everything else checked out.
Last updated: 2026-12-28.

This documents how to add an iPhone to the Wayo Phone Farm console
(`usb-console/`), which today is **Android-only** (`adb` + `scrcpy`).

---

## 1. Summary / TL;DR

- The console mirrors + controls Android phones via `adb` (transport) and
  `scrcpy` (H.264 video + binary control channel). An iPhone has **no adb and
  no scrcpy**, so each layer needs an iOS equivalent (see §5).
- Target device generation is **iPhone 7 / 7 Plus on iOS 15.x**. This is the
  *easy* iOS generation: **no Developer Mode, no iOS-17 CoreDevice/RSD tunnel,
  classic Developer Disk Image, and AVFoundation USB screen capture works.**
- Probe on the test unit (iPhone 7, iOS 15.8.7) confirmed:
  - USB enumeration: **OK**
  - `usbmuxd` (the iOS "adb"): **OK**
  - AVFoundation video source: **NOT exposed** while the phone is locked/asleep
- **Current blocker:** the phone is a kid phone with a **Screen Time usage
  limit**, so it locks itself → no capture source. This must be resolved before
  the technical work can continue.

## 2. Test device

| | |
|---|---|
| Model | iPhone 7 |
| iOS | 15.8.7 (max for iPhone 7/7+ is 15.8.x — they cannot run iOS 16+) |
| UDID / USB serial | `27a91cff1be89f1ec024eb9f3684ed9e94d42f45` |
| USB | Apple, ProductID `0x12a8`, 480 Mb/s |
| Constraint | **Screen Time / usage time limit (kid phone)** → auto-locks |

## 3. Host Mac (verified)

| | |
|---|---|
| macOS | 12.7.6 Monterey |
| CPU | Intel (x86_64) |
| Xcode | **only CommandLineTools** (no full Xcode) → max installable Xcode here is **14.2** |
| Homebrew | **not installed** |
| iOS tooling present | **none** (`ffmpeg`, `idb`, `libimobiledevice`, `pymobiledevice3`, `go-ios` all missing) |
| `usbmuxd` | present (built into macOS), running |

Install tools manually into `~/wayo-prefix/bin/` like `adb`/`scrcpy` were.

## 4. Why iOS 15 devices are easy

| | iOS 15 (iPhone 7/7+) | iOS 16 | iOS 17+ |
|---|---|---|---|
| Developer Mode | not required | **required** | required |
| Developer Disk Image | classic mount | ok | **personalized DDI + CoreDevice/RSD tunnel** |
| AVFoundation USB capture | works | works | works |
| idb / WDA input | well supported | ok | flaky |

So the hard parts (Developer Mode, iOS-17 tunneling) **do not apply here.**

## 5. Architecture to add

| Layer | Android today | iOS equivalent |
|---|---|---|
| Transport / discovery | `adb devices -l` ([server.mjs](../usb-console/server.mjs)) | `usbmuxd` → `pymobiledevice3` / `idb` / `libimobiledevice` |
| Video | scrcpy H.264 ([live.mjs](../usb-console/live.mjs)) → decoded by [video.js](../usb-console/video.js) | `ffmpeg -f avfoundation` (QuickTime mechanism) **or** `idb video-stream` |
| Input (tap/swipe/text/key) | scrcpy control channel ([pointer.mjs](../usb-console/pointer.mjs)) | `idb ui tap/swipe/text` **or** signed WebDriverAgent |

Reusable as-is: the tile grid, `#tous` wall, gesture model, and WS multiplexing
in [app.js](../usb-console/app.js). Add one driver `usb-console/ios-live.mjs`
plus iOS rows in the inventory, and route `/action` to idb/WDA for iOS serials.

Video note: feed H.264 into the framing [video.js](../usb-console/video.js)
already expects (4-byte `h264` magic + 12-byte per-packet header + config/key
flags), or adapt the decoder.

## 6. Chosen stack (when resuming)

1. **Transport / DDI:** `pymobiledevice3` via `/usr/bin/pip3` (Python 3.9).
   Mounts the Developer Disk Image itself → **no Xcode required.**
2. **Video:** `ffmpeg` static macOS x86_64 build, `-f avfoundation`.
3. **Input:** `idb` (`idb ui ...`) first — no code signing.
   Fallback: **WebDriverAgent** (needs an Apple Developer cert; free cert = 7-day
   re-sign, paid = 1 year). Max Xcode here is 14.2, which is fine for iOS 15.
4. **Integration:** new `usb-console/ios-live.mjs`; merge iOS devices into the
   `/devices` inventory in [server.mjs](../usb-console/server.mjs); iOS badge in UI.

## 7. Probe results (2026-12-28)

- USB: iPhone enumerated (`0x12a8`).
- `usbmuxd` `ListDevices`: returns the device (UDID, `ConnectionType: USB`). ✅
- AVFoundation `DiscoverySession`: `count: 0` — source not present. ❌
- Camera TCC: was `notDetermined`, granted → `authorized`. Still `count: 0`.
  → **camera permission is not the blocker.**
- Screen Recording granted to Terminal. (Note: the *responsible* TCC app for
  IDE-spawned shells may be the IDE, not Terminal — grant permissions to both.)

Interpretation: the iPhone screen-capture source is unavailable **because the
phone is locked/asleep**, consistent with the Screen Time limit.

## 8. How to keep an iPhone usable in a farm

1. **Disable the Screen Time / usage limit** (needs the Screen Time passcode):
   Settings → Screen Time → turn off, or remove App Limits / Downtime.
   *(This is the actual unblocker for the kid phone.)*
2. **Auto-Lock = Never**: Settings → Display & Brightness → Auto-Lock → Never.
3. **Keep it on power** so it stays awake.
4. Optional kiosk: Guided Access (Settings → Accessibility) or supervise via
   **Apple Configurator 2** + single-app mode.
5. Unlock the phone while working; a locked phone yields no/locked capture.

## 9. Next steps (checklist for next session)

- [ ] Remove Screen Time limit on the iPhone (see §8.1).
- [ ] Set Auto-Lock = Never, keep on power, unlock.
- [ ] Re-run `/tmp/usbmux-probe.py` and `/tmp/avaf-probe.swift` → expect AVF
      `count >= 1` and an `iPhone` entry.
- [ ] Confirm QuickTime shows the iPhone: QuickTime → File → New Movie
      Recording → source dropdown.
- [ ] Install `pymobiledevice3` (`/usr/bin/pip3`) and `ffmpeg` into `~/wayo-prefix`.
- [ ] Capture a test frame: `ffmpeg -f avfoundation -i "<index>" -frames:v 1 out.png`.
- [ ] Mount DDI: `pymobiledevice3 mounter auto-mount` (or `--udid <UDID>`).
- [ ] Install `idb`; test `idb ui tap`, `idb ui text`.
- [ ] Prototype `usb-console/ios-live.mjs` and wire inventory + `/action`.
- [ ] Repeat with iPhone 7 Plus (second unit) once the first works.

## 10. Probe scripts (reference)

These lived in `/tmp` during the session and may be cleared. Contents are
reproduced here so nothing is lost — re-create them in `/tmp` (or a repo
`tools/` dir) to re-run.

`usbmux-probe.py` — confirms `usbmuxd` sees the device (stdlib only):

```python
import socket, struct, plistlib, json
req = {"MessageType": "ListDevices", "ClientVersionString": "wayo-probe",
       "ProgName": "wayo-probe", "kLibUSBMuxVersion": 3}
body = plistlib.dumps(req)
hdr = struct.pack("<IIII", 16 + len(body), 1, 8, 1)
s = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
s.connect("/var/run/usbmuxd")
s.sendall(hdr + body)
s.settimeout(3)
def read_frame():
    h = b""
    while len(h) < 16:
        c = s.recv(16 - len(h))
        if not c: return None
        h += c
    length, version, msg, tag = struct.unpack("<IIII", h)
    data = b""
    while len(data) < length - 16:
        c = s.recv(length - 16 - len(data))
        if not c: break
        data += c
    return msg, plistlib.loads(data)
try:
    while True:
        fr = read_frame()
        if fr is None: break
        msg, pl = fr
        print(json.dumps(pl, indent=2, default=str))
        if pl.get("MessageType") == "Result": break
except socket.timeout:
    print("(timeout)")
```

`avaf-probe.swift` — lists AVFoundation video sources:

```swift
import AVFoundation
print("camera auth:", AVCaptureDevice.authorizationStatus(for: .video).rawValue)
let disc = AVCaptureDevice.DiscoverySession(
    deviceTypes: [.externalUnknown, .builtInWideAngleCamera],
    mediaType: nil, position: .unspecified)
print("count:", disc.devices.count)
for d in disc.devices { print(" -", d.uniqueID, "|", d.localizedName, "|", d.modelID) }
```

Run: `swift /tmp/avaf-probe.swift` (Swift 5.7 ships with CommandLineTools;
`.external` is macOS 14+, so use `.externalUnknown` on Monterey).

## 11. Caveats

- **iOS input latency** will be higher than Android's direct scrcpy channel —
  inherent to iOS, not a code issue.
- **Signing** is the main recurring cost if we go the WDA route (free certs
  expire every 7 days). idb avoids signing.
- `idb` on Monterey/Intel can be fiddly — validate early with a real unit.
- No clipboard-paste equivalent as clean as scrcpy's `SET_CLIPBOARD paste=1`;
  WDA/idb type text into a focused field instead.
- macOS 12 caps Xcode at 14.2 (fine for iOS 15; would be a problem for iOS 17+).

## 12. Open questions

- Do we have the Screen Time passcode / can the limit be removed?
- How many iPhones total (1 now, or 7 / 7+ pair, or more)?
