# YES 2026 raffle

The live raffle for the YES 2026 Year-End Socializing event. Encoders type names on their phones. An Admin shows the stage full screen and draws one name at a time.

![The raffle stage with names on coloured tiles, ready to spin](tests/browser/approved/laptop-screen-ready.png)

It is an ordinary website with its own online database. It uses no AI while it runs.

## How the raffle works

1. Participants write their name, Purok and Group on a paper form. Encoders type them in.
2. **Minor Prize:** the wall spins for 5 seconds and stops on a name. Every Purok wins exactly 2, in random order.
3. **Major Prize:** opens when Minor is finished. Again exactly 2 for every Purok.
4. **Grand Prize:** one for each Purok, 13 in all.
5. A name that isn't claimed in time gives the place back to the same Purok.

Everyone who can still win has the same chance in each draw, using the browser's secure random numbers. Prizes are never named on the raffle screen. The full rules are in [docs/BUILD_SPEC.md](docs/BUILD_SPEC.md).

If the internet drops, names wait on the phone and are sent when it is back, and the raffle keeps running on the laptop.

Every Admin can run the draw from their own phone or laptop. The device that presses **Present full screen** has all the sound, and every screen moves together.

## Try it on your computer

Needs [Node](https://nodejs.org) 22.12 or newer.

```bash
npm install
npm start
```

Open the address it prints. It lets you make the first Admin sign-in. This copy forgets everything when you stop it.

## Put it online

It is made for [Netlify](https://www.netlify.com): `netlify.toml` has the settings, and the database is Netlify Blobs.

Set one secret environment variable, `OWNER_CODE`, to at least 20 random characters. The first Admin sign-in is then made at `https://your-site/#owner-<that code>`. Keep that link private. It also gives an Admin a new PIN if everyone is locked out.

## Tests

```bash
npm test
```

The browser checks need Google Chrome, and Safari's engine for the iPhone check:

```bash
npx playwright install webkit
tests/browser/all.sh
```

They include the Encoder's pages on iPhone and Android sizes, a whole event with 6 phones and 2 laptops, and compare every page with the approved pictures. The pictures were taken on a Mac, so text can look slightly different elsewhere.

`tests/browser/many-encoders.mjs` puts 12 phones and 2 laptops on a hosted test copy at once. It empties that copy, so it only accepts an address that starts with `try--`. Such a copy has its own database:

```bash
netlify deploy --no-build --dir dist --functions netlify/functions --alias try
```

## No real names here

Never commit real names: no lists, spreadsheets, photos of forms or screenshots with real people. Every name in this repository is made up.

## Licences

The fonts Besley and Sofia Sans use the SIL Open Font License, and three.js uses the MIT License. Their texts are in [licences](licences).
