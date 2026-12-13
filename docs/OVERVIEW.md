# Pandora: project overview

Pandora is a browser tool about glacial floods in the Himalaya. It replays three real floods on 3D satellite terrain. An engineer can use it to test how much warning each village downstream would get and where river sensors should go. It runs as a static website, with no server and nothing to install.

## The problem

On 3 October 2023, South Lhonak Lake in Sikkim, India, drained about 50 million m³ of water into the Teesta valley. The flood destroyed the Teesta III dam at Chungthang. 55 people died, 74 are still missing, and about 25,900 buildings were damaged from Sikkim to Bangladesh. No warning reached the villages.

On 26 August 2026, a glacial collapse about 600 m wide near the Nepal–China border sent a flood 108 km down the Bhote Koshi and Trishuli rivers into Nepal. Its exact cause is still unresolved. The flood destroyed the Rasuwagadhi border crossing and six hydropower plants, and the river at Galchhi rose 9 m in 30 minutes. Officials in Rasuwa said they had no advance indication. Nepal reported at least 1,399 dead as of 15 September 2026.

The third site, Dig Tsho in the Khumbu, burst on 4 August 1985 after an ice avalanche fell into the lake. It released 5 to 7 million m³ of water and destroyed a hydro plant 11 km downstream and 14 bridges.

Once a flood like this starts, its path down the valley can be modelled. In 2023 and 2026, what was missing was someone detecting it and warning the villages in time.

## How it works

The pipeline (Python) feeds the viewer (JavaScript) in five steps.

1. Collect: free global data, namely Sentinel-1 radar images, Sentinel-2 optical images, Copernicus GLO-30 terrain at 30 m, and ERA5 weather.
2. Measure: offset tracking compares two optical images of the moraine, the wall of rock and ice that holds a lake back, to see whether it moved. Motion on stable bedrock sets the noise floor of about 0.3 to 0.4 m.
3. Forecast: a particle filter combines that motion, the weather and a slope-stability model into a probability that the dam fails.
4. Simulate: a 1-D diffusive-wave model routes the flood down the real river path and gives arrival time and depth at each village.
5. Plan: sensor positions and alert delays turn arrival times into warning time for each village.

## Features

The replay runs fast between villages and slows as the flood reaches each one. The houses there collapse under a dust cloud, and one fact from the record appears, such as how many people died. A six-step walkthrough follows the pipeline, with the camera moving to each part and pins marking the lake, the moraine and the satellite. Clicking the satellite explains what it measures.

In the Simulate panel an engineer can change the released volume, debris load, breach time, channel width and roughness, and the flood runs again in the browser. The tool also runs 30 floods with varied inputs, draws them from above and highlights the run that best matches the recorded flows and arrival times.

The sensor planner places water-level stations on the river. The alarm sounds only when two sensors upstream of a village have tripped, so one faulty gauge or a rockfall cannot set it off. "Suggest best spots" picks the best pair and adds a backup station. The evacuation plan then shows each village's minutes to spare or minutes short, and exports as CSV. Engineers can also load their own terrain file and simulate a new valley.

## Why it matters

On Bhote Koshi the answer is hard: even with sensors just below the collapse, Rasuwagadhi and Timure get about 20 minutes, 10 short of the 30 minutes the default plan assumes. The collapse site is on the border, so those sensors may need data shared between Nepal and China, and the villages need a faster alert and a shorter route to high ground. Planners can see that before the next flood.

## Limits

This is a working prototype for planning and sends no real warnings. Channel width, roughness and debris load in the flood model are assumptions. On South Lhonak the forecast step was tested blind on data up to the end of 2021, and it did not warn before the 2023 failure because the moraine's motion stayed below the noise floor. The Bhote Koshi arrival times come from the geopera reconstruction, which is itself a model.
