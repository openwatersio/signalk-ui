// A busy boat for `npm run perf`: about 140 paths on your own vessel, each sent by its own source at the rate an NMEA 2000
// network sends it, and 60 other vessels. Values wander, so every number changes with every update.
module.exports = (app) => {
  const id = 'signalk-perf-busy-boat'
  const timers = []
  let t = 0
  const wander = (base, swing, speed, phase = 0) =>
    base + swing * Math.sin(t * speed + phase) + swing * 0.1 * Math.random()
  let sent = 0
  const send = (source, values, context) => {
    sent += values.length
    app.handleMessage(id, { context, updates: [{ $source: `perf.${source}`, values }] })
  }
  const every = (hz, run) => timers.push(setInterval(run, 1000 / hz))
  const groups = []
  const group = (hz, source, make) => groups.push({ hz, source, make })

  // 10 Hz: what a fast heading sensor, GPS and wind instrument send.
  group(10, 'gps', () => [
    {
      path: 'navigation.position',
      value: { latitude: 47.6 + wander(0, 0.01, 0.01), longitude: -122.4 + wander(0, 0.01, 0.013) }
    },
    { path: 'navigation.speedOverGround', value: wander(3.2, 0.4, 0.3) },
    { path: 'navigation.courseOverGroundTrue', value: wander(1.2, 0.1, 0.2) }
  ])
  group(10, 'heading', () => [
    { path: 'navigation.headingMagnetic', value: wander(1.1, 0.08, 0.5) },
    { path: 'navigation.headingTrue', value: wander(1.35, 0.08, 0.5) },
    { path: 'navigation.rateOfTurn', value: wander(0, 0.02, 0.7) }
  ])
  group(10, 'attitude', () => [
    { path: 'navigation.attitude', value: { roll: wander(0.1, 0.08, 0.9), pitch: wander(0, 0.03, 1.1), yaw: 0 } }
  ])
  group(10, 'wind', () => [
    { path: 'environment.wind.speedApparent', value: wander(7, 2, 0.4) },
    { path: 'environment.wind.angleApparent', value: wander(0.6, 0.2, 0.3) }
  ])
  group(5, 'derived', () => [
    { path: 'environment.wind.speedTrue', value: wander(6, 2, 0.4) },
    { path: 'environment.wind.angleTrueWater', value: wander(0.9, 0.2, 0.3) },
    { path: 'environment.wind.directionTrue', value: wander(2.2, 0.2, 0.3) },
    { path: 'performance.velocityMadeGood', value: wander(2.5, 0.4, 0.3) },
    { path: 'performance.polarSpeedRatio', value: wander(0.8, 0.1, 0.3) }
  ])
  group(5, 'rudder', () => [{ path: 'steering.rudderAngle', value: wander(0, 0.1, 0.8) }])
  group(2, 'log', () => [
    { path: 'navigation.speedThroughWater', value: wander(3.1, 0.4, 0.3) },
    { path: 'navigation.log', value: 1234567 + t * 3 },
    { path: 'navigation.trip.log', value: 4567 + t * 3 }
  ])
  group(2, 'depth', () => [
    { path: 'environment.depth.belowTransducer', value: wander(12, 3, 0.1) },
    { path: 'environment.depth.belowKeel', value: wander(10.5, 3, 0.1) },
    { path: 'environment.depth.belowSurface', value: wander(12.4, 3, 0.1) },
    { path: 'environment.water.temperature', value: wander(285, 1, 0.01) }
  ])
  for (const engine of ['port', 'starboard'])
    group(4, `engine.${engine}`, () => [
      { path: `propulsion.${engine}.revolutions`, value: wander(30, 2, 0.2) },
      { path: `propulsion.${engine}.temperature`, value: wander(355, 2, 0.05) },
      { path: `propulsion.${engine}.oilPressure`, value: wander(350000, 10000, 0.1) },
      { path: `propulsion.${engine}.oilTemperature`, value: wander(370, 2, 0.05) },
      { path: `propulsion.${engine}.coolantTemperature`, value: wander(358, 2, 0.05) },
      { path: `propulsion.${engine}.alternatorVoltage`, value: wander(14.1, 0.2, 0.1) },
      { path: `propulsion.${engine}.fuel.rate`, value: wander(0.000002, 0.0000003, 0.1) },
      { path: `propulsion.${engine}.runTime`, value: 360000 + t },
      { path: `propulsion.${engine}.engineLoad`, value: wander(0.5, 0.1, 0.1) },
      { path: `propulsion.${engine}.boostPressure`, value: wander(150000, 5000, 0.1) },
      { path: `propulsion.${engine}.transmission.oilPressure`, value: wander(1200000, 10000, 0.1) },
      { path: `propulsion.${engine}.transmission.oilTemperature`, value: wander(340, 2, 0.05) }
    ])
  for (const battery of ['house', 'start', 'bow', 'aux'])
    group(1, `battery.${battery}`, () => [
      { path: `electrical.batteries.${battery}.voltage`, value: wander(13.1, 0.3, 0.05) },
      { path: `electrical.batteries.${battery}.current`, value: wander(-8, 6, 0.07) },
      { path: `electrical.batteries.${battery}.power`, value: wander(-100, 80, 0.07) },
      { path: `electrical.batteries.${battery}.temperature`, value: wander(293, 2, 0.01) },
      { path: `electrical.batteries.${battery}.capacity.stateOfCharge`, value: wander(0.8, 0.1, 0.005) },
      { path: `electrical.batteries.${battery}.capacity.timeRemaining`, value: wander(36000, 3000, 0.01) }
    ])
  for (const solar of ['arch', 'bimini'])
    group(1, `solar.${solar}`, () => [
      { path: `electrical.solar.${solar}.voltage`, value: wander(13.8, 0.3, 0.05) },
      { path: `electrical.solar.${solar}.current`, value: wander(10, 6, 0.07) },
      { path: `electrical.solar.${solar}.panelVoltage`, value: wander(38, 4, 0.05) },
      { path: `electrical.solar.${solar}.panelPower`, value: wander(200, 80, 0.07) },
      { path: `electrical.solar.${solar}.yieldToday`, value: 3600000 + t * 100 }
    ])
  group(1, 'inverter', () => [
    { path: 'electrical.inverters.main.ac.voltage', value: wander(120, 1, 0.1) },
    { path: 'electrical.inverters.main.ac.current', value: wander(4, 2, 0.1) },
    { path: 'electrical.inverters.main.ac.frequency', value: wander(60, 0.1, 0.1) },
    { path: 'electrical.inverters.main.dc.voltage', value: wander(13.1, 0.2, 0.1) },
    { path: 'electrical.inverters.main.dc.current', value: wander(-40, 10, 0.1) },
    { path: 'electrical.chargers.shore.voltage', value: wander(14.2, 0.1, 0.1) },
    { path: 'electrical.chargers.shore.current', value: wander(20, 5, 0.1) }
  ])
  const tanks = [
    ['fuel', 'port'],
    ['fuel', 'starboard'],
    ['freshWater', 'bow'],
    ['freshWater', 'stern'],
    ['blackWater', '0'],
    ['wasteWater', '0'],
    ['liveWell', '0'],
    ['lubrication', '0']
  ]
  for (const [kind, name] of tanks)
    group(0.4, `tank.${kind}.${name}`, () => [
      { path: `tanks.${kind}.${name}.currentLevel`, value: wander(0.6, 0.2, 0.01, name.length) },
      { path: `tanks.${kind}.${name}.currentVolume`, value: wander(0.12, 0.04, 0.01, name.length) },
      { path: `tanks.${kind}.${name}.capacity`, value: 0.2 }
    ])
  for (const place of ['outside', 'inside', 'engineRoom', 'refrigerator', 'freezer', 'mainCabin'])
    group(0.5, `env.${place}`, () => [
      { path: `environment.${place}.temperature`, value: wander(290, 4, 0.01, place.length) },
      { path: `environment.${place}.humidity`, value: wander(0.6, 0.1, 0.01, place.length) },
      { path: `environment.${place}.pressure`, value: wander(101300, 300, 0.005) }
    ])
  group(1, 'course', () => [
    { path: 'navigation.course.calcValues.bearingTrue', value: wander(1.2, 0.05, 0.1) },
    { path: 'navigation.course.calcValues.distance', value: wander(5000, 100, 0.01) },
    { path: 'navigation.course.calcValues.velocityMadeGood', value: wander(3, 0.3, 0.1) },
    { path: 'navigation.course.calcValues.crossTrackError', value: wander(0, 20, 0.1) },
    { path: 'navigation.course.calcValues.timeToGo', value: wander(1600, 100, 0.01) },
    { path: 'navigation.gnss.satellites', value: 12 },
    { path: 'navigation.gnss.horizontalDilution', value: wander(0.9, 0.1, 0.1) },
    { path: 'navigation.gnss.antennaAltitude', value: wander(3, 1, 0.1) },
    { path: 'navigation.datetime', value: new Date().toISOString() }
  ])

  // 60 other vessels, each heard every 2 to 10 seconds as class A and B targets are.
  const others = Array.from({ length: 60 }, (_, i) => ({
    context: `vessels.urn:mrn:imo:mmsi:${366000000 + i * 137}`,
    name: `Vessel ${i + 1}`,
    seconds: 2 + (i % 5) * 2
  }))

  return {
    id,
    name: 'Busy boat',
    schema: { type: 'object', properties: {} },
    start() {
      every(10, () => (t += 0.1))
      // Plugins that forward or log data say how much they have handled, and the server tells every admin's page each
      // time. PERF_STATUS=off leaves that out, to see what it costs.
      if (process.env.PERF_STATUS !== 'off') every(1, () => app.setPluginStatus(`${sent} readings sent`))
      for (const { hz, source, make } of groups) every(hz, () => send(source, make()))
      for (const [i, other] of others.entries()) {
        send('ais', [{ path: '', value: { name: other.name, mmsi: other.context.split(':').pop() } }], other.context)
        timers.push(
          setInterval(
            () =>
              send(
                'ais',
                [
                  {
                    path: 'navigation.position',
                    value: { latitude: 47.6 + i * 0.002 + wander(0, 0.005, 0.02, i), longitude: -122.4 - i * 0.002 }
                  },
                  { path: 'navigation.speedOverGround', value: wander(4, 2, 0.1, i) },
                  { path: 'navigation.courseOverGroundTrue', value: wander(2, 1, 0.1, i) },
                  { path: 'navigation.headingTrue', value: wander(2, 1, 0.1, i) }
                ],
                other.context
              ),
            other.seconds * 1000
          )
        )
      }
    },
    stop() {
      for (const timer of timers) clearInterval(timer)
      timers.length = 0
    }
  }
}
