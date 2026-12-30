# Licenses of the plugin settings schemas

Each schema in this folder is copied from the npm package its file names, under that package's license. This file keeps what each license asks to go with a copy.

## Apache-2.0

The [LICENSE](../../LICENSE) at the top of this repository is the text of the license these packages are under:

- ais-forwarder 0.5.0, by Harri Kapanen
- caveman-chartplotter 1.7.0, by Zach Hoeken
- hoekens-anchor-alarm 2.13.3, by Zach Hoeken
- pypilot-autopilot-provider 1.1.5, by AdrianP
- @rhizomatics/signalk-ble-sensors-plugin 1.2.0, by Jey Burrows
- @rhizomatics/signalk-bluetti-plugin 2.3.0, by jey burrows
- @rhizomatics/signalk-einklabel-plugin 1.3.3, by jey burrows
- signalk-anchoralarm-plugin 2.0.1, by Scott Bender. Its `package.json` says ISC
- signalk-buddylist-plugin 1.3.1
- signalk-cloud 1.8.0, by Scott Bender. Its `package.json` says ISC
- signalk-distance-to-shore 0.3.1, by Jean-Laurent Girod. Its NOTICE follows.
- signalk-espos-charts 0.2.0, by Dirk Wahrheit
- signalk-espos-manager 0.12.1, by Dirk Wahrheit
- signalk-forecast-dataset-provider 0.4.1, by Jean-Laurent Girod
- signalk-forward-watch 0.3.0, by SkipperDon
- signalk-grib-weather-provider 0.8.0, by Jean-Laurent Girod
- signalk-n2k-switching 2.1.0, by Scott Bender. Its `package.json` says MIT
- signalk-path-mapper 1.3.2
- signalk-pmtiles-plugin 1.2.2, by AdrianP
- signalk-postgsail 0.6.1, by Francois Lacroix
- signalk-racer 2.1.0
- signalk-sailboat-simulator 0.6.0. Copyright 2026 Jean-Laurent Girod
- signalk-saillogger 6.1.0, by Saillogger LLC
- signalk-starlink-offshore 0.1.3. Copyright 2026 Christopher Roberts. Its NOTICE follows.
- signalk-starlink 1.1.0, by Ilker Temir
- signalk-target-fusion 0.3.1, by Dirk Wahrheit
- signalk-tidal-currents 0.8.1, by Marcel Verpaalen
- signalk-tides 2.5.0, by Brandon Keepers
- signalk-to-influxdb 1.11.0, by Teppo Kurki. Its `package.json` says ISC
- signalk-to-influxdb2 2.3.0, by Teppo Kurki
- signalk-venus-plugin 2.5.0, by Scott Bender. Its `package.json` says MIT
- signalk-victron-ble 0.1.9, by Stefano Rivera
- signalk-watch-schedule 1.2.0, by Zach Hoeken
- @signalk/aisreporter 1.5.0, by Teppo Kurki
- @signalk/charts-plugin 3.10.0, by Mikko Vesikkala
- @signalk/collision-alerts 0.11.1
- @signalk/course-provider 1.5.1, by AdrianP
- @signalk/open-meteo-provider 1.4.1, by AdrianP
- @signalk/resources-provider 1.6.0, by AdrianP
- @signalk/set-system-time 1.5.0
- @signalk/signalk-autopilot 2.6.0. Its `package.json` says ISC
- @signalk/signalk-node-red 4.6.0, by Scott Bender
- @signalk/tracks-plugin 3.10.0, by Teppo Kurki
- @signalk/udp-nmea-plugin 2.0.0, by Teppo Kurki
- @signalk/vedirect-serial-usb 1.9.0. Copyright 2018 Joachim Bakke, Fabian Tollenaar and Karl-Erik Gustafsson
- sk-ais-status-plugin 1.0.0, by AdrianP
- vhfinfo 0.0.47. Its `package.json` says ISC

### NOTICE of signalk-distance-to-shore

```text
# Notice

`signalk-distance-to-shore` source code is licensed under Apache-2.0.

The bundled coastline database is derived from OpenStreetMap data and is subject to the Open Database License (ODbL). OpenStreetMap attribution must be preserved when redistributing generated coastline datasets.

Data attribution:

- © OpenStreetMap contributors
- https://www.openstreetmap.org/copyright

The bundled coastline data is provided as non-certified auxiliary information. It is not a navigation chart and must not be used as the sole source for safe navigation.
```

### NOTICE of signalk-starlink-offshore

```text
Bundled boundary data
=====================

SignalK Starlink Offshore ships pre-converted, compressed world datasets for
two layers used to classify the vessel's maritime zone:

  1. territorial sea  - Marine Regions (VLIZ) Territorial Seas (12NM) v4
  2. coast            - Marine Regions (VLIZ) land + internal waters +
                        archipelagic waters, dissolved per country

The two layers share the same baselines and tile cleanly, so a position never
falls into a sliver between them. The coast is everything landward of the
baselines the territorial sea is measured from (land and internal /
archipelagic waters); there is no separate land versus internal-waters
distinction.

1. Territorial seas
-------------------
Source data:
  Maritime Boundaries Geodatabase: Territorial Seas (12NM), version 4
  Flanders Marine Institute (VLIZ), 2023
  https://www.marineregions.org/  ·  https://doi.org/10.14284/633

License:
  Creative Commons Attribution 4.0 International (CC-BY 4.0)
  https://creativecommons.org/licenses/by/4.0/
  Original terms-of-use text kept verbatim in `geodata/LICENSE_12NM_v4.txt`.

2. Coast
--------
Source data (all Flanders Marine Institute, VLIZ):
  Maritime Boundaries Geodatabase: World Internal Waters, version 4
    https://www.marineregions.org/  ·  https://doi.org/10.14284/631
  Maritime Boundaries Geodatabase: Archipelagic Waters, version 4
    https://www.marineregions.org/  ·  https://doi.org/10.14284/629
  World Countries 2014 land (the normal baseline of the boundaries),
    accessed via the VLIZ WFS (`MarineRegions:worldcountries_esri_2014`,
    https://geo.vliz.be/geoserver)
  The three are dissolved into one polygon set per country by
  `tools/build-coast.js`.

License:
  Creative Commons Attribution 4.0 International (CC-BY 4.0)
  https://creativecommons.org/licenses/by/4.0/
  Terms kept verbatim in `geodata/LICENSE_InternalWaters_v4.txt`,
  `geodata/LICENSE_ArchipelagicWaters_v4.txt` and
  `geodata/LICENSE_VLIZ_land.txt`.

Terms of use of the Marine Regions data:
  VLIZ data "is not meant to be used for legal, economical (in the sense of
  exploration of natural resources) or navigational purposes" and "has no
  legal value whatsoever". It is provided for scientific, educational and
  research purposes. The maritime zone and country status reported by this
  plugin is therefore informative only and must not be relied upon for the
  safety or legality of a voyage. Please consult official charted boundaries.

No endorsement by VLIZ / Marine Regions is implied.
```

## MIT, stated in package.json only

These packages name MIT as their license in `package.json` and have no license file with its text. The text of MIT follows the list.

- @meri-imperiumi/signalk-autostate 0.6.4, by Henri Bergius
- @meri-imperiumi/signalk-logbook 0.15.1, by Henri Bergius
- @meri-imperiumi/signalk-teltonika-rutx11 0.7.3, by Henri Bergius
- @noforeignland/signalk-to-noforeignland 2.0.0, by Dirk Wahrheit
- signalk-engine-hours 1.8.0, by Karl-Erik Gustafsson
- signalk-n2k-switching 2.1.0, by Scott Bender
- signalk-venus-plugin 2.5.0, by Scott Bender

```text
Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
```

## ISC, stated in package.json only

These packages name ISC as their license in `package.json` and have no license file with its text. The text of ISC follows the list.

- signalk-anchoralarm-plugin 2.0.1, by Scott Bender
- signalk-cloud 1.8.0, by Scott Bender
- signalk-n2kais-to-nmea0183 2.0.3
- signalk-to-influxdb 1.11.0, by Teppo Kurki
- @signalk/signalk-autopilot 2.6.0
- vhfinfo 0.0.47

```text
Permission to use, copy, modify, and/or distribute this software for any purpose with or without fee is hereby granted, provided that the above copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORT, ARISING FROM, OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
```

## @captnoliv/signalk-autopolar 1.5.0

MIT, from the package's license file:

```text
MIT License

Copyright (c) 2026 Olivier Brial

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## crowd-depth 1.3.0

MIT, from the package's license file:

```text
MIT License

Copyright (c) 2026 Open Waters

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## @mxtommy/kip 4.8.5

MIT, from the package's license file:

```text
MIT License

Copyright (c) 2023 mxtommy

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

This repository may not be used to train machine learning or AI models
without explicit permission from the author.
```

## openweather-signalk 1.2.3

MIT, from the package's license file:

```text
MIT License

Copyright © 2024 Inspired Technologies GmbH (www.inspiredtechnologies.eu)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## @sailingnaturali/signalk-dsc 0.11.0

MIT, from the package's license file:

```text
MIT License

Copyright (c) 2026 Bryan Clark

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## @sailingrotevista/rotevista-dash 10.0.0

MIT, from the package's license file:

```text
MIT License

Copyright (c) 2026 Sailing Rotevista

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## signalk-aiscast 0.8.1

MIT, from the package's license file:

```text
MIT License

Copyright (c) 2026 Open Water Software, LLC <openwaters.io>

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
```

## signalk-anchor-mapper 0.2.2

MIT, from the package's license file:

```text
MIT License

Copyright (c) 2026 Tobias Rosenstock

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## signalk-charts-provider-simple 2.39.0

MIT, from the package's license file:

```text
MIT License

Copyright (c) 2025 Signal K Community

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## signalk-esphelm 0.8.0

MIT, from the package's license file:

```text
MIT License

Copyright (c) 2025 batuakan

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## signalk-instrument-widgets 1.3.0

MIT, from the package's license file:

```text
MIT License

Copyright (c) 2026 Joel Kozikowski

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## signalk-lume-ti 0.16.3

BSD-3-Clause, from the package's license file:

```text
BSD 3-Clause License

Copyright (c) 2026, DeepBlue Dynamics LLC, Kord Campbell, and Steve Harris

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this
   list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice,
   this list of conditions and the following disclaimer in the documentation
   and/or other materials provided with the distribution.

3. Neither the name of the copyright holder nor the names of its
   contributors may be used to endorse or promote products derived from
   this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

## signalk-onvif-camera 1.4.1

MIT, from the package's license file:

```text
The MIT License (MIT)

Copyright (c) 2016 - 2018 Futomi Hatano
Copyright (c) 2022 Karl-Erik Gustafsson

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## signalk-parquet 1.0.1

MIT, from the package's license file:

```text
MIT License

Copyright (c) 2025 Maurice Tamman

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## signalk-stowage-mgmt 1.5.1

MIT, from the package's license file:

```text
MIT License

Copyright (c) 2026 Tobias Rosenstock

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## signalk-wiring 0.9.10

MIT, from the package's license file:

```text
MIT License

Copyright (c) 2026 Tobias Rosenstock

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
