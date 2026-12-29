# OpenNetworkAnalysis

A product of [OpenMetaPlatform](https://github.com/openp2pdesign/OpenMetaPlatform). It shows **the network of the people of a project**: who answers and mentions whom in the discussions, and who changes the same things.

This is stage 1: one view, **Network**. Later it will be a part of the Meta-Design layer, beside OpenMetaDesign, with the same code. A later view, in Design, will be called **Network Analysis**: it is for the networks that a group studies.

## What it does

- **All edges, Discussions, Changes.** Discussions have a direction and changes don't, so they are never measured together. With All edges, everybody looks the same.
- **Size and colour**: Degree, In-degree and Out-degree (only Discussions), Betweenness, Eigenvector, PageRank, Closeness.
- **Colour by communities**, with the resolution. Each community also has a number.
- **Choose a person or a line** to see who, how many, and when.
- Zoom, Fit, a legend, and when the network was calculated.

The platform calculates all the numbers, with its analysis service (`docs/platform/NETWORKS.md` in the platform). This product calculates only the places of the people, in the browser.

Good to know:

- **Only mentions give edges in Discussions for now.** The platform doesn't record yet which message answers which.
- A change counts after a minute.
- **The drawing can't be used with a keyboard, or with a screen reader.** The buttons and the choices can, and so can the list of a chosen person's links. But the first person can only be chosen in the drawing. A table for that comes in the next stage.
- The drawing needs WebGL 2. Without it, the view says so and the rest of the project works.

## Try it

It needs Docker and Meteor, and the platform's repo. From the platform's folder:

1. Put this product in the slot, and install the packages:

       bin/use-product <path or git URL of this repo>
       (cd app && meteor npm install)
       (cd tests && meteor npm ci)

2. Start the analysis service, from the platform's own folder `analysis/`. An older image can give answers that the platform refuses.

       docker build -t openmeta-analysis-ona analysis
       docker run -d --rm --name ona-analysis -p 127.0.0.1:8010:8000 openmeta-analysis-ona

3. Start the app, with a database of its own (`METEOR_LOCAL_DIR`: any new folder):

       cd app
       export IP=$(ipconfig getifaddr en0)
       METEOR_LOCAL_DIR=$HOME/.ona-dev ANALYSIS_URL=http://127.0.0.1:8010 ROOT_URL=http://$IP:3200 meteor run --port 3200

   `ROOT_URL` is for the phone: the drawing is loaded from that address. With `localhost` there, a phone can't load it. (`ipconfig` is for macOS.)

4. In another terminal, from the platform's folder, make the invented project (25 people, five months). It says the address, the username and the password:

       BASE=http://localhost:3200 tests/run example.js

   It refuses to write in a database that is not empty, or not on this computer.

On a phone in the same Wi-Fi: `http://<IP>:3200`, with the number of `$IP`.

## Files

| File | What |
|---|---|
| `product.json`, `both.js`, `server.js`, `client.js` | the product's declaration, for the platform |
| `brand.js`, `files.js`, `tokens.json`, `public/` | the brand. `files.js` is the only place with the address of the product's files. **The logos are provisional**: put others in `public/`, with the same names |
| `ui/network_view.js`, `.html` | the view: its source is the method `projectNetwork` |
| `ui/network_look.js` | **all the colours and sizes of the drawing**, and only here |
| `ui/network/` | a network with its choices, for any source and any look: `network.js` (choices, states, texts), `drawing.js` (sigma.js), `place.js` (the places), `appearance.js` (sizes and colours from numbers), `names.js` (which names are written), `data.js` (lines and sums) |
| `i18n/en.i18n.json` | the texts |
| `tests/` | see [tests/app/README.md](tests/app/README.md) |

**Two networks in one page.** `{{> OnaNetwork source=source look=look}}` has its data and choices for itself, and no ids. `source.ask(options)` returns a promise of an answer as the one of `projectNetwork`. Another view gives another source and other colours.

**The places.** `placePeople()` takes the people and the lines, and gives the places. It works once, on both networks and all the dates, with [ForceAtlas2](https://graphology.github.io/standard-library/layout-forceatlas2.html): the same data give the same places to everybody. Between the circles there is room for the largest size, so nobody moves when the measure changes. When the project has new edges, the places can change.

**The libraries** (sigma.js, graphology) are loaded only when the view opens.

## Licence

AGPL-3.0, see `LICENSE`. sigma, @sigma/node-border, graphology, graphology-types and graphology-layout-forceatlas2 are MIT.
