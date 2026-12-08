Office presets: the machines of one office, so that its setup needs no typing and no code change.

presets\<office>\devices.json    the machines (name, ip, port 4370, commKey) - no secret in it, kept in git
                                  unit2 = Rachi Unit 2 (192.168.1.x, from the Attendance Management program's machine list)

Setup for an office (the punch-sync.json holds the server key: keep it and the exe out of git and chat):
  1. On the office's server make the key and restart its app:
       node <app>/deploy/signin-layer/make-link-key.mjs --write-to <data folder>/app.env
  2. punch-sync.json = {"server": "https://<the office's address>", "key": "<make-link-key.mjs --show <data folder>/app.env>"}
  3. powershell -ExecutionPolicy Bypass -File installer\build-setup.ps1 -Preset <punch-sync.json> -Devices presets\<office>\devices.json -Out <exe>
  4. Run the exe once on the office PC (it must be on the machines' network). Punch Sync starts by itself with Windows.

A machine added later: Machines tab > Add machine in the app, or one more line in %LOCALAPPDATA%\BiometricAttendance\devices.json
and restart the app (a line is added only when its IP:port is not in the list; a machine deleted in the app stays deleted until the file changes).
