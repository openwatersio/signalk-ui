// Settings published by two real extensions.
window.AIS_SCHEMA={
 "type": "object",
 "properties": {
  "targetExpirySeconds": {
   "type": "number",
   "title": "Target expiry (seconds)",
   "description": "A target is dropped from live tracking after this long without a message.",
   "default": 3600,
   "minimum": 60
  },
  "h3Resolution": {
   "type": "number",
   "title": "Coverage cell resolution (H3)",
   "description": "H3 resolution of coverage cells. 5 is about 20 km across (10 km edges), 6 about 7 km (3.7 km edges), 7 about 3 km (1.4 km edges). Finer cells make larger files and overlays.",
   "default": 6,
   "minimum": 3,
   "maximum": 8
  },
  "coverageDistancePercentile": {
   "type": "number",
   "title": "Coverage distance percentile cap",
   "description": "Coverage skips cells with fewer than 3 reports that lie farther than this percentile of the distances in the window, so bogus positions do not inflate the footprint. 100 disables the cap.",
   "default": 99,
   "minimum": 50,
   "maximum": 100
  },
  "ownPositionMaxAgeSeconds": {
   "type": "number",
   "title": "Own position maximum age (seconds)",
   "description": "Older own positions are treated as unknown; reports received then count toward rates but not toward distance, sectors or coverage.",
   "default": 60,
   "minimum": 1
  },
  "coverageRetentionDays": {
   "type": "number",
   "title": "Coverage retention (days)",
   "description": "How long the daily coverage cell files are kept. The map and the plotter overlay show up to 7 days.",
   "default": 14,
   "minimum": 1
  },
  "publishIntervalMinutes": {
   "type": "number",
   "title": "Publish interval (minutes)",
   "description": "How often the statistics paths are published to the server and its history provider. Counters stay exact at any interval; charts read from history are no finer than this. The sector distances are published once an hour regardless. The paths declare a stale data timeout of twice this interval the first time the plugin starts; the server keeps that value, so after choosing a longer interval, raise the timeout of the paths in the Data Browser metadata, or they show as stale between publishes.",
   "default": 5,
   "enum": [
    1,
    2,
    3,
    4,
    5,
    6,
    10,
    12,
    15,
    20,
    30,
    60
   ]
  },
  "publishOverlay": {
   "type": "boolean",
   "title": "Offer the coverage and sector overlays to chart plotters",
   "description": "Registers two Plotter Extensions overlays, coverage cells and sectors, for example for Freeboard-SK.",
   "default": true
  },
  "sentenceEvents": {
   "type": "array",
   "title": "Server events to read AIS from",
   "description": "nmea0183 is NMEA 0183 input and N2KAnalyzerOut is NMEA 2000 input, as the server decodes it. Events carrying raw NMEA 0183 sentences also work, such as nmea0183AISout from converter plugins like signalk-n2kais-to-nmea0183, which NMEA 2000 input no longer needs. If the same receiver reaches two of these events, every message counts twice.",
   "items": {
    "type": "string"
   },
   "uniqueItems": true,
   "default": [
    "nmea0183",
    "N2KAnalyzerOut"
   ]
  },
  "sourceStatistics": {
   "type": "boolean",
   "title": "Statistics per server event",
   "description": "Also count messages, positions, distances and message health for each server event above, to compare antennas or receivers. Each event adds 43 counter paths at every publish interval, about 12,000 history rows a day at 5 minutes, so with two events the history load about doubles.",
   "default": false
  },
  "jumpSpeedLimitKnots": {
   "type": "number",
   "title": "Implausible jump speed (knots)",
   "description": "A position that implies a faster speed from the previous one counts as an implausible jump in the message health figures.",
   "default": 60,
   "minimum": 10
  },
  "jumpSpeedLimitHighSpeedKnots": {
   "type": "number",
   "title": "Implausible jump speed, high-speed and WIG craft (knots)",
   "description": "The same for ship types 40 to 49 (high-speed craft, such as hovercraft ferries) and 20 to 29 (wing in ground craft).",
   "default": 120,
   "minimum": 10
  },
  "jumpSpeedLimitAircraftKnots": {
   "type": "number",
   "title": "Implausible jump speed, SAR aircraft (knots)",
   "description": "The same for SAR aircraft (message 9).",
   "default": 600,
   "minimum": 10
  },
  "skipImplausibleJumps": {
   "type": "boolean",
   "title": "Leave implausible jumps out of distance and the long-range log",
   "description": "A position counted as an implausible jump still counts as a message and a position, but not toward distance, sectors, coverage, the long-range log or propagation alerts. One bogus position is two jumps, out and back, so the real position after it is left out too. A vessel's first position is never a jump.",
   "default": false
  },
  "weatherPaths": {
   "type": "array",
   "title": "Weather paths for range vs weather",
   "description": "Numeric paths of this vessel to chart against the reception range, read back from the history provider as hourly averages. The provider must record them. At most 8; wildcards are not accepted.",
   "items": {
    "type": "string"
   },
   "uniqueItems": true,
   "maxItems": 8,
   "default": [
    "environment.outside.pressure",
    "environment.outside.temperature",
    "environment.outside.relativeHumidity",
    "environment.water.temperature"
   ]
  },
  "modeDriftRadiusMeters": {
   "type": "number",
   "title": "Stationary drift radius (metres)",
   "description": "Without a navigation.state, the vessel counts as stationary while its own position stays within this distance for the drift time below, and as underway once it leaves. The default allows for a boat swinging at anchor. Coverage cells are kept per mode.",
   "default": 200,
   "minimum": 50,
   "maximum": 2000
  },
  "modeDriftMinutes": {
   "type": "number",
   "title": "Stationary drift time (minutes)",
   "description": "How long the own position must stay within the drift radius to count as stationary.",
   "default": 10,
   "minimum": 2,
   "maximum": 60
  },
  "propagationAlerts": {
   "type": "boolean",
   "title": "Propagation alerts",
   "description": "Raise a notification while the reception range is well above normal, as in a tropospheric ducting opening. Normal is the median hourly p99 distance of the last 7 days, so alerts start once 24 hours with at least 20 reports are known. Adds one path, propagation.ratio.",
   "default": false
  },
  "propagationFactor": {
   "type": "number",
   "title": "Propagation alert: range factor",
   "description": "The p99 distance of the recent window must be at least this many times the normal p99.",
   "default": 2,
   "minimum": 1.2,
   "maximum": 10
  },
  "propagationMinVessels": {
   "type": "number",
   "title": "Propagation alert: vessels beyond normal",
   "description": "At least this many vessels must have been received beyond the normal p99 distance in the recent window, so one bogus position cannot raise the alert.",
   "default": 3,
   "minimum": 1,
   "maximum": 50
  },
  "propagationSustainMinutes": {
   "type": "number",
   "title": "Propagation alert: duration (minutes)",
   "description": "Both conditions must hold this long before the alert is raised, and fail this long before it clears.",
   "default": 15,
   "minimum": 1,
   "maximum": 60
  },
  "propagationWindowMinutes": {
   "type": "number",
   "title": "Propagation alert: recent window (minutes)",
   "description": "The recent p99 distance and the vessels beyond normal are taken over this many minutes.",
   "default": 15,
   "minimum": 5,
   "maximum": 60
  },
  "propagationNotificationState": {
   "type": "string",
   "title": "Propagation alert: notification state",
   "description": "The SignalK notification state the alert is raised with; displays rank alarm and emergency above warn and alert.",
   "default": "warn",
   "enum": [
    "alert",
    "warn",
    "alarm",
    "emergency"
   ]
  },
  "propagationNotificationMethods": {
   "type": "array",
   "title": "Propagation alert: notification methods",
   "description": "How displays should present the alert. Visual alone asks them to stay silent.",
   "items": {
    "type": "string",
    "enum": [
     "visual",
     "sound"
    ]
   },
   "uniqueItems": true,
   "default": [
    "visual"
   ]
  },
  "propagationSuppressUnderway": {
   "type": "boolean",
   "title": "Propagation alert: quiet while underway",
   "description": "No alert while the vessel is underway, when range changes with the position anyway. While the mode is unknown, alerts are not held back.",
   "default": true
  }
 }
};
window.N2K=[
{"key":"ATTITUDE","title":"Attitude (127257)","paths":["navigation.attitude"]},
{"key":"BATTERYv2","title":"Battery (127506 & 127508)","paths":[]},
{"key":"COG_SOGv2","title":"COG & SOG (129026)","paths":["navigation.courseOverGroundTrue","navigation.speedOverGround"]},
{"key":"DEPTHv2","title":"Depth (128267)","paths":["environment.depth.belowTransducer"]},
{"key":"EXHAUST_TEMPERATURE","title":"Temperature, exhaust (130312)","paths":[]},
{"key":"ENGINE_PARAMETERS","title":"Engine Parameters (127489,127488)","paths":[]},
{"key":"ENVIRONMENT_PARAMETERS","title":"Atmospheric Pressure (130311)","paths":["environment.outside.pressure"]},
{"key":"GPS_LOCATIONv2","title":"Location (129025,129029)","paths":["navigation.position"]},
{"key":"HEADINGv2","title":"Heading (127250)","paths":["navigation.headingMagnetic","navigation.magneticVariation"]},
{"key":"HUMIDITY_OUTSIDE","title":"Outside Humidity (PGN130313)","paths":["environment.outside.relativeHumidity"]},
{"key":"HUMIDITY_INSIDE","title":"Inside Humidity (PGN130313)","paths":["environment.inside.relativeHumidity"]},
{"key":"LEEWAY","title":"Leeway (128000)","paths":["performance.leeway"]},
{"key":"magneticvariation","title":"Magnetic Variation (127258)","paths":["navigation.magneticVariation","navigation.magneticVariation.source"]},
{"key":"xte","title":"Cross Track Error (129283)","paths":["navigation.course.calcValues.crossTrackError"]},
{"key":"navigationdata","title":"Navigation Data (129284)","paths":["navigation.course.calcValues.distance","navigation.course.calcValues.bearingTrue","navigation.course.calcValues.bearingTrackTrue","navigation.course.nextPoint","navigation.course.calcValues.velocityMadeGood","navigation.course.calcValues.calcMethod","notifications.navigation.arrivalCircleEntered","notifications.navigation.perpendicularPassed","navigation.course.activeRoute"]},
{"key":"routewpinformation","title":"Route/WP Information (129285)","paths":[]},
{"key":"NOTIFICATIONS","title":"Notifications (126983, 126985)","paths":[]},
{"key":"PRESSURE_ATMOSPHERIC","title":"Atmospheric Pressure (130314)","paths":["environment.outside.pressure"]},
{"key":"RAYMARINE","title":"Raymarine (Seatalk) Alarms (65288)","paths":["notifications.navigation.anchor","notifications.mob"]},
{"key":"RAYMARINE","title":"Raymarine (Seatalk) Display Brightness (126720)","paths":[]},
{"key":"RAYMARINENAV","title":"Raymarine Route and Waypoint Information (130848, 130918)","paths":["navigation.course.calcValues.distance","navigation.course.calcValues.bearingTrue","navigation.course.calcValues.bearingMagnetic","navigation.course.activeRoute"]},
{"key":"ENVIRONMENT_PARAMETERS_SEA","title":"Sea/Air Temp (130310)","paths":["environment.water.temperature","environment.outside.temperature","environment.outside.pressure"]},
{"key":"SetDrift","title":"Set/Drift (129291)","paths":["environment.current.setTrue","environment.current.drift"]},
{"key":"SOLAR","title":"Solar as Battery (127506 & 127508)","paths":[]},
{"key":"SPEED","title":"Speed (128259)","paths":["navigation.speedThroughWater"]},
{"key":"SYSTEM_TIMEv2","title":"System Time (126992)","paths":[]},
{"key":"TANKS","title":"Tank Levels (127505)","paths":[]},
{"key":"TRUE_HEADING","title":"TrueHeading (127250)","paths":["navigation.headingTrue"]},
{"key":"WINDv2","title":"Wind (130306)","paths":["environment.wind.angleApparent","environment.wind.speedApparent"]},
{"key":"WIND_TRUE_GROUND","title":"Wind True over ground (130306)","paths":["environment.wind.directionTrue","environment.wind.speedOverGround"]},
{"key":"WIND_TRUE","title":"Wind True over water (130306)","paths":["environment.wind.angleTrueWater","environment.wind.speedTrue"]}
];
