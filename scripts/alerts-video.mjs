// Records the video Google Play asks for with the Android alerts service: the app finds a boat, pairs with it, turns on
// alerts, is closed, sounds the boat's alarm on the locked phone, and stops listening once alerts are off.
// docs/native/releasing.md says how to set it up.
//
//   ANDROID_SERIAL=emulator-5554 npm run video:alerts [file.webm]
//
// It clears the app's data, so it only runs on an emulator, and only on the one it is given.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'

const APP = 'io.openwaters.signalk'
const ALARM = { path: 'notifications.environment.inside.bilge', message: 'High water in the bilge' }
/** How long the emulator can record, in seconds. */
const LIMIT = 170
const server = `localhost:${process.env.PORT ?? '3000'}`
const serial = process.env.ANDROID_SERIAL
const file = path.resolve(process.argv[2] ?? '.signalk/alerts-video.webm')
const sdk = process.env.ANDROID_HOME
const adbPath = sdk ? path.join(sdk, 'platform-tools/adb') : 'adb'

if (!/^emulator-\d+$/.test(serial ?? '')) {
  throw new Error('Set ANDROID_SERIAL to the emulator to record, such as emulator-5554. `adb devices` lists them.')
}
// The emulator's console can't take a path with a space in it, and a recording that fails shouldn't replace a good one.
const recording = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'alerts-video-')), 'alerts.webm')

const adb = (...args) =>
  execFileSync(adbPath, ['-s', serial, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
const shell = (command) => adb('shell', command).trim()
const emulator = (...args) => {
  const answer = adb('emu', ...args)
  // The console says what went wrong in its answer, and adb still exits with 0.
  if (/^KO/m.test(answer)) throw new Error(`The emulator refused "${args.join(' ')}": ${answer.trim()}`)
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }

/** What is on the screen, by its text or description. Nothing while it moves too much to be read. */
function onScreen() {
  // A read that fails leaves the last screen's file, which would be tapped as if it were this one.
  const xml = shell(
    'rm -f /sdcard/window.xml; uiautomator dump /sdcard/window.xml >/dev/null 2>&1; cat /sdcard/window.xml 2>/dev/null; true'
  )
  return [...xml.matchAll(/<node [^>]*>/g)].map(([node]) => {
    const value = (name) =>
      (node.match(new RegExp(` ${name}="([^"]*)"`))?.[1] ?? '').replace(
        /&(amp|lt|gt|quot|apos);/g,
        (_, name) => ENTITIES[name]
      )
    const [left, top, right, bottom] = (value('bounds').match(/\d+/g) ?? [0, 0, 0, 0]).map(Number)
    return { text: value('text') || value('content-desc'), x: (left + right) / 2, y: (top + bottom) / 2 }
  })
}

/** Waits for something to be on the screen, and answers with every one there is. */
async function find(matches, name, seconds = 15) {
  const end = Date.now() + seconds * 1000
  let items
  do {
    items = onScreen()
    const found = items.filter((item) => matches(item.text))
    if (found.length) return found
    await sleep(500)
  } while (Date.now() < end)
  const seen = items.map((item) => item.text).filter(Boolean)
  throw new Error(`"${name}" didn't show up. On the screen: ${seen.join(' | ')}`)
}

async function tap(text) {
  const [item] = await find((shown) => shown === text, text)
  await tapOn(item)
}

async function tapOn({ text, x, y }) {
  shell(`input tap ${Math.round(x)} ${Math.round(y)}`)
  console.log(`Tapped ${text}`)
  await sleep(800)
}

async function request(url, options = {}) {
  const response = await fetch(`http://${server}${url}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...options.headers }
  })
  if (!response.ok) throw new Error(`${url} answered ${response.status}`)
  return response
}
const login = await request('/signalk/v1/auth/login', {
  method: 'POST',
  body: JSON.stringify({ username: 'admin', password: 'admin' })
})
const { token } = await login.json()
const headers = { Authorization: `Bearer ${token}`, Cookie: `JAUTHENTICATION=${token}` }

/** Approves only the phone that shows its request, since others on the network can ask too. */
async function approvePhone() {
  const end = Date.now() + 15_000
  let asking
  while (!asking) {
    if (Date.now() > end) throw new Error(`${server} has no request that the phone shows`)
    const waiting = await (await request('/skServer/security/access/requests', { headers })).json()
    const shown = onScreen().map((item) => item.text)
    asking = waiting.find((one) => shown.includes(one.accessDescription))
    if (!asking) await sleep(500)
  }
  await request(`/skServer/security/access/requests/${encodeURIComponent(asking.accessIdentifier)}/approved`, {
    method: 'PUT',
    headers,
    // Each recording asks as a new phone, and none needs its access for longer.
    body: JSON.stringify({ expiration: '1h', permissions: 'readwrite' })
  })
}

async function setAlarm(state) {
  const socket = new WebSocket(`ws://${server}/signalk/v1/stream?subscribe=none&token=${token}`)
  await new Promise((resolve, reject) => {
    socket.onopen = resolve
    socket.onerror = socket.onclose = () => reject(new Error(`Can't open a stream to ${server}`))
  })
  const value = { state, method: state === 'normal' ? [] : ['visual', 'sound'], message: ALARM.message }
  socket.send(JSON.stringify({ context: 'vessels.self', updates: [{ values: [{ path: ALARM.path, value }] }] }))
  await sleep(500)
  socket.close()
  // The stream doesn't say when it turns a value away.
  const saved = await (
    await request(`/signalk/v1/api/vessels/self/${ALARM.path.replaceAll('.', '/')}`, { headers })
  ).json()
  if (saved.value.state !== state) throw new Error(`The alarm on ${server} is still ${saved.value.state}, not ${state}`)
}

/** Whether Android runs the alerts service. Its notification can be out of sight while it does. */
const isListening = () => shell(`dumpsys activity services ${APP}`).includes('.alerts.AlertService')

const statusBar = (command) => shell(`am broadcast -a com.android.systemui.demo -e command ${command}`)

// Older ones don't ask before an app looks at the network, which the video has to show.
const sdkLevel = Number(shell('getprop ro.build.version.sdk'))
if (sdkLevel < 37) throw new Error(`${serial} runs Android API ${sdkLevel}, and the video needs 37 or later`)
emulator('avd', 'name')

const boat = await (await request('/signalk/v1/api/vessels/self/name', { headers })).json()
const [width, height] = shell('wm size').match(/\d+/g).slice(-2).map(Number)
const center = Math.round(width / 2)

let isRecording = false
let isDone = false
try {
  // One that is still up from before sounds as soon as alerts are on, and not again on the locked phone.
  await setAlarm('normal')
  shell(`pm clear ${APP}`)
  shell('settings put system show_touches 1; settings put global sysui_demo_allowed 1')
  for (const command of [
    'enter',
    'clock -e hhmm 1000',
    'battery -e level 100 -e plugged false',
    'network -e wifi show -e level 4 -e fully true',
    'network -e mobile hide',
    'notifications -e visible false'
  ])
    statusBar(command)
  // An emulator that just started cuts off the clock until its colors change.
  shell('cmd uimode night yes; sleep 1; cmd uimode night no')
  // An emulator puts notices of its own beside the app's.
  for (const [key] of shell('cmd notification list').matchAll(/^-?\d+\|android\|.*$/gm))
    shell(`cmd notification snooze --for 600000 '${key.trim()}'`)
  shell('input keyevent KEYCODE_WAKEUP; wm dismiss-keyguard; input keyevent KEYCODE_HOME')
  await sleep(1000)

  emulator('screenrecord', 'start', '--time-limit', String(LIMIT), recording)
  isRecording = true
  const started = Date.now()
  shell(`am start -n ${APP}/.MainActivity`)
  await sleep(2000)

  await tap('Find my boat')
  await tap('Allow')
  await find((text) => text === boat, boat)
  // Boats turn up one at a time, and another with this name can be the next.
  await sleep(4000)
  const boats = await find((text) => text === boat, boat)
  if (boats.length > 1) throw new Error(`More than one boat on this network is called ${boat}`)
  await tapOn(boats[0])
  await tap('Request access')
  await sleep(2500)
  await approvePhone()
  await sleep(2500)

  await tap('Account')
  await tap('Alerts on this phone')
  await find((text) => text === 'Never your only alarm', 'Never your only alarm')
  await tap('Off')
  await tap('Allow')
  await sleep(2500)

  // Swiping the app away shows that the service outlives it.
  shell('input keyevent KEYCODE_APP_SWITCH')
  await sleep(2000)
  shell(`input swipe ${center} ${Math.round(height * 0.57)} ${center} ${Math.round(height * 0.03)} 120`)
  await sleep(1500)
  shell('input keyevent KEYCODE_HOME; cmd statusbar expand-notifications')
  await find((text) => text === 'Listening for alarms', 'Listening for alarms')
  if (!isListening()) throw new Error("The alerts service isn't running after the app was closed")
  await sleep(2000)
  shell('cmd statusbar collapse')
  await sleep(1000)

  shell('input keyevent KEYCODE_SLEEP')
  await sleep(2500)
  await setAlarm('emergency')
  await sleep(6000)
  if (!onScreen().some((item) => item.text === ALARM.message))
    throw new Error("The alarm didn't come up on the locked phone")
  await tap('Open')
  await sleep(3000)

  // The alarm is over first, so the video doesn't show someone turning alerts off to be rid of one.
  await setAlarm('normal')
  await find((text) => text === 'This has ended', 'This has ended')
  await sleep(2000)
  await tap('Account')
  await tap('Alerts on this phone')
  // Account says "On" too, until the page has opened.
  await find((text) => text === 'Never your only alarm', 'Never your only alarm')
  await tap('On')
  await find((text) => text === 'Off', 'Off')
  await sleep(1500)
  shell('cmd statusbar expand-notifications')
  await sleep(3000)
  if (isListening()) throw new Error('The alerts service still runs after alerts were turned off')
  const shown = await find(Boolean, 'Notifications')
  if (shown.some((item) => item.text === 'Listening for alarms'))
    throw new Error('The notification still shows after alerts were turned off')
  if (Date.now() - started > LIMIT * 1000)
    throw new Error('It took longer than the emulator records, so the end is missing')
  isDone = true
} finally {
  const cleanUp = [
    () => isRecording && emulator('screenrecord', 'stop'),
    () => setAlarm('normal'),
    () => shell('settings put system show_touches 0'),
    () => statusBar('exit')
  ]
  for (const step of cleanUp) {
    try {
      await step()
    } catch (error) {
      process.exitCode = 1
      console.error(`Couldn't clean up: ${error.message}`)
    }
  }
  if (isDone) {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.copyFileSync(recording, file)
    console.log(`Recorded ${file}`)
  }
  fs.rmSync(path.dirname(recording), { recursive: true })
}
