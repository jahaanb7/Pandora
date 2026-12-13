Pandora is a browser tool for the engineers and officials who decide how villages below a glacial lake get warned of a flood.

Why it matters. Glacial lakes in the Himalaya are held back by moraines, walls of loose rock and ice. When one fails, the flood reaches the first villages within minutes. South Lhonak Lake in Sikkim burst on 3 October 2023: 55 people died, 74 are missing, and no warning reached the villages. On 26 August 2026 a glacial collapse sent a flood 108 km down the Bhote Koshi into Nepal, and officials in Rasuwa had no advance indication.

How it works. A Python pipeline uses free global data: Sentinel-1 radar, Sentinel-2 optical images, Copernicus GLO-30 terrain at 30 m and ERA5 weather. Offset tracking on Sentinel-2 images measures whether a moraine is moving, and a particle filter turns that motion into a probability of failure. A 1-D diffusive-wave model then routes the flood down the real river path. The viewer replays it in 3D in the browser.

Our solution has three parts.

Simulation. Change the volume, debris load, breach time or roughness and the flood reruns. Thirty runs with varied inputs are scored against recorded flows, and the best fit drives the map. Every village gets an arrival time and depth.

Sensor planning. Place water-level stations on the river. The alarm sounds only when two upstream sensors agree, so one faulty gauge cannot set it off. "Suggest best spots" picks the best pair plus a backup, so losing any one station still leaves two.

Evacuation plan. Set the alert delay and the time people need to reach high ground. Each village shows minutes to spare or minutes short, and the table exports as CSV.

Together they answer one question: is there enough time? On Bhote Koshi, even with sensors at the collapse, the two border villages get about 20 of the 30 minutes the plan needs. Planners see where they need earlier detection or a shorter route to high ground.

Pandora is a planning prototype and sends no real warnings.
