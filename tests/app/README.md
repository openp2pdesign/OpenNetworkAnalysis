# Tests

Without the app, from the platform's folder: `bin/check-product` checks the contract and runs `tests/network.test.mjs` (the lines, the numbers, the places, the names).

With the app running and this product in the slot:

- **`network.js`**: the view. The numbers on the screen are those of the method; each choice asks only for what it needs; every state; the three widths, with screenshots; two networks in one page, with other data, colours and choices; the keyboard; nothing left after ten openings.

      ANALYSIS_REAL_URL=http://127.0.0.1:8010 BASE=http://localhost:3200 tests/run network.js

  The app must run with `ANALYSIS_URL=http://127.0.0.1:8099`, as for the platform's own `networks.js`. There the test puts a door to the real service, and closes it to see what the app says. So the two tests can't run at the same moment. `ONLY=numbers,widths` runs only some parts.
- **`example.js`** is not a test: it makes the invented project (the main README, "Try it"). `network.js` makes the same one, for people of its own.

What no test can say: how it goes on a real phone, in Safari and in Firefox.
