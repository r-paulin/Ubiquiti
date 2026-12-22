---
order: 200
title: "PoE, explained"
section: "Hardware"
asset:
  kind: image
  src: ../../assets/slides/slide-20.svg
  alt: "PoE, explained \u2014 placeholder artwork, replace with the final photo or screenshot"
  fit: contain
---

Most UniFi devices are powered over the Ethernet cable itself — **Power over Ethernet**. One run to the ceiling carries data and electricity, which is why installs look clean and placement stays flexible.

| Standard | Power (typical) | Used for |
| --- | --- | --- |
| 802.3af (PoE) | up to 15.4W | Small APs, phones |
| 802.3at (PoE+) | up to 30W | APs, cameras, access readers |
| 802.3bt (PoE++) | up to 60-90W | High-power APs, PTZ cameras |

Check each device's draw against the switch budget — PoE mistakes are discovered at noon on install day, never in planning.
