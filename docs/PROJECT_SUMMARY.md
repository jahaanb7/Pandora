Pandora is a browser tool for engineers who plan flood warnings for villages below glacial lakes. It replays three floods (Bhote Koshi 2026, South Lhonak 2023, Dig Tsho 1985) on 3D satellite terrain and tests warning times.

Why it matters. South Lhonak Lake in Sikkim burst on 3 October 2023: 55 people died, 74 are missing, and no warning reached the villages.

Inspiration. On 26 August 2026 at Bhote Koshi, a glacial collapse sent a flood 108 km into Nepal, and Rasuwa officials had no advance indication. In both floods the water could be modelled once it started, yet nobody detected it in time.

How it works. A Python pipeline reads Sentinel-1 radar, Sentinel-2 optical, Copernicus GLO-30 terrain and ERA5 weather data. Offset tracking compares two optical images of a moraine (the rock and ice wall holding a lake back); stable bedrock sets a noise floor of about 0.3 to 0.4 m. A particle filter turns motion, weather and slope stability into a failure probability. A 1-D diffusive-wave model routes the flood down the river.

Simulation: change volume, debris, breach time, channel width or roughness and it reruns. Thirty varied runs are scored against recorded flows; the best fit gives each village an arrival time and depth.

Sensor planning: place water-level stations. The alarm sounds only when two upstream sensors agree, so one faulty gauge cannot trigger it. "Suggest best spots" picks the best pair plus a backup.

Evacuation plan: set the alert delay and the time needed to reach high ground. Each village shows minutes to spare or short.

Finding: on Bhote Koshi, with sensors at the collapse, Rasuwagadhi and Timure get about 20 of the 30 minutes the plan needs. They need earlier detection upstream or a shorter route to high ground.

Limits: a planning prototype that sends no real warnings, with a simplified flood model. The South Lhonak forecast, tested blind on data to end of 2021, gave no warning before 2023 because moraine motion stayed below the noise floor.
