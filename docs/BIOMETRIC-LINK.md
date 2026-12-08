# Punch intake (Punch Sync): the office machines to a hosted server, by themselves

The attendance machines (eSSL KE1, KE2, b4 at 192.168.11.x) are on the office network; a server on the internet cannot reach them. So the office computer sends
the punches **to** the server - nobody has to press anything.

```
machines --> Biometric Attendance app (office PC, 127.0.0.1:5180) --> Punch Sync --HTTPS POST /__link/punches--> sign-in layer --> /api/machine-punches --> database
```

* **Punch Sync** (`biometric-web/link/punch-sync.mjs`, 1 file, no packages) runs on the office PC. Every 10 minutes it starts the Biometric Attendance app if it is not
  running, asks it to download each machine, and sends the punches to the server (everything since the start day the first time, then the last 35 days whenever the app has
  new punches, otherwise only a "still alive" message). It only makes outgoing HTTPS calls: nothing is opened in the office router.
* The **server** keeps every punch in its database (`lib/machine-store.ts`, one record per month; a punch is stored once, repeats are ignored). Biometric Machine Setup,
  Employee Match, Biometric Fetch and the Multi Punch report work from those stored punches.
* **Time Updation > "Update from machines"** (one click) copies the month's stored punches into the attendance and calculates it. "Biometric Fetch" is the same with a
  preview.

## Setup (once)

1. On the server: `BIOMETRIC_LINK_KEY` in the settings file (make it with `node payroll-web/deploy/signin-layer/make-link-key.mjs --write-to <settings file>`, show it with
   `--show <file>`; restart the web app).
2. On the office PC: install the Biometric Attendance app (BiometricAttendance_Setup), unpack the *Punch Sync* package, double-click **Install Punch Sync.cmd**. It saves the
   start-up shortcut, so from then on Punch Sync (and with it the Biometric Attendance app) starts when the PC is switched on and the user signs in to Windows.
   A package made for this office already contains `punch-sync.json` with the server address and the key (a secret: keep it private); without it the window asks for
   the address and the key once.

Check: Utilities > Biometric Machine Setup shows "The office computer sends the machine punches by itself - last received N minutes ago".

## Safety

* Every call needs the key (constant-time compare, wrong keys are locked out per address, a browser call with an Origin header is refused). The push is checked in the layer
  (`cleanPush`) and again by the application; the application accepts it only with the layer's secret internal key.
* Punch Sync only READS from the local app (machine list, punches export, "download this machine now"), talks to one server only, never follows a redirect and never writes
  what the server answered into its log as it is.
* Wrong key, server off or no internet: Punch Sync keeps trying every 2 minutes and says so in `%LOCALAPPDATA%\BiometricAttendance\punch-sync.log`.

## Troubleshooting

* `Start Punch Sync.cmd --test` asks the server once whether it is reachable and accepts the key. `--once` does one round and stops (the window shows what happened).
* "No punches have arrived" on the screen: the office PC is off / not signed in, has no internet, or the key differs. The log says which.
* A machine shown "Not connected": the Biometric Attendance app on the office PC cannot reach it (cable, IP, power).
* Old punches that a machine delivers late (it was off for days) are sent automatically: the last 35 days are re-sent whenever the app's punch count changes.