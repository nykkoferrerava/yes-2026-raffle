# YES 2026 raffle website: build spec

Version 3, 23 December 2026. This says exactly how the website works. If the site and this document disagree, one of them is wrong and gets fixed.

## 1. What it is

A website for one event: the YES 2026 Year-End Socializing raffle. Its main job is to be on the big screen, live, as a television stage, while names are drawn. Everything else is there to get names in before that and to keep a correct record after it.

It is an ordinary website with its own address and its own online database. It uses no AI, and nobody needs a Claude account. Encoders type names on their own phones, and the Admin runs the raffle from a laptop.

There is also a **practice copy** as a Claude artifact. It looks and works the same, but it saves in one browser only and shares nothing. Real names go in the website, not in the practice copy.

## 2. The day, step by step

| Step | Who | What happens |
|---|---|---|
| Arrive | Participant | Fills in a paper form at the venue: Name, Purok, Group. |
| Type in | Encoders, Admins | Copy each form into the website. |
| Close the list | Admin | Checks the count against the stack of forms, then closes the list. Looks at the warning about Puroks with too few names. |
| Present | Admin | Puts the stage on the projector, full screen. |
| Minor Prize | Admin | One name at a time until every Purok has 2 winners, 26 in all. |
| Major Prize | Admin | Opens when Minor is finished. Again 2 for every Purok, 26 in all. |
| Grand Prize | Admin | By Group: BUK 4, KAD 3, BIN 3, PNK 3. |
| Last draws | Admin | Wild Card and General draw, if wanted. |
| Claim | Winner | Comes forward before the timer ends. The Admin confirms. |
| After | Admin | Copies the list of winners. |

## 3. Who can do what

There are two roles. The first Admin sign-in is made with the **owner link**, a private address that only the owner gets.

| | Encoder | Admin |
|---|---|---|
| Open the raffle screen | | Yes |
| Add names, and fix a name they typed | Yes | Yes |
| Fix or remove any name | | Yes |
| Close or reopen the list | | Yes |
| Add or remove practice names | | Yes |
| Run the raffle and confirm winners | | Yes |
| Winners, Prizes, copy lists | | Yes |
| Add and remove Encoders and Admins | | Yes |
| Event settings, history, clear the draws, start again | | Yes |

Each person has their own username and 6-digit PIN, so actions are recorded under a real name. No email is needed. Nobody can remove themselves, so one Admin always remains.

## 4. Game logic

### 4.1 People

- A person has a **Name**, a **Purok** (P1 to P13) and a **Group** (BUK, KAD, BIN, PNK). All three are required.
- The same name can't be added twice. Capital letters, extra spaces, dots and commas are ignored when comparing. If they really are two people, add a middle initial.

| State | Meaning | Can be drawn for |
|---|---|---|
| In the draw | Not called yet | Minor, Major, Grand, General draw |
| Called | Name is on screen, timer running | Nothing |
| Won | Confirmed present | Nothing |
| Missed | Did not come forward | Nothing, until marked back |
| Back | Missed, but an Admin has seen them in the hall | Wild Card only |
| Out | Missed the Wild Card call too | Nothing |

### 4.2 Prizes and rounds

The rounds run in a fixed order. The next one opens only when the one before it is finished.

| Order | Prize | Winners | Who can be drawn |
|---|---|---|---|
| 1 | Minor Prize | Each Purok wins exactly 2, 26 in all | Everyone in a Purok that doesn't have its 2 yet |
| 2 | Major Prize | Each Purok wins exactly 2, 26 in all | The same, counted again for Major |
| 3 | Grand Prize | BUK 4, KAD 3, BIN 3, PNK 3 | Everyone in a Group that still has a place |
| After | Wild Card | 1 | People marked back |
| After | General draw | No limit | Everyone still in the draw |

- Nobody picks a Purok. One button draws from everyone who can still win in this round.
- When a Purok has its 2, it leaves that round. When a Group has all its places, it leaves the Grand Prize.
- A winner is out of every later draw.
- These are the starting numbers. The Prizes page can change them, but never below what is already drawn.

### 4.3 Drawing a name

1. The Admin moves the stage to the next round. The wall shows the names and how many are in the draw.
2. **Start.** The site picks one person at that moment.
3. The wall spins for exactly 5 seconds and stops by itself on that person. There is no Stop and no Cancel.
4. The name fills the wall and is read aloud: "Congratulations, " and the name.
5. After the voice, the claim timer starts: 10, 20 or 30 seconds, as set by an Admin.
6. The Admin presses **Present** and the prize is given. **Not here**, or the timer reaching zero, means missed. A key pressed at the very moment the wall stops is ignored: Present works once the name can be read, Not here once the timer has started. A press just after the timer runs out, or just after another Admin's press, is ignored too.

One draw at a time. Nothing else can start while the wall is spinning or a timer is going.

### 4.4 A missed name

- A missed name doesn't count as one of the Purok's 2. The place stays with the same Purok and is drawn again. In the Grand Prize it stays with the same Group.
- The person can't be drawn for Minor, Major, Grand or General again.
- If they come back, an Admin marks them **back in the hall**. They then have one chance at the Wild Card.
- If they miss the Wild Card call, they are out, and the Wild Card can be drawn again from the others.

### 4.5 Fixing mistakes

- **Put back:** an Admin can undo any draw, except while the wall is spinning. The person returns to the draw and the place opens again.
- **Change to given:** for a winner who reached the stage as the timer ended. Not once that place has gone to someone else.
- If a draw from an earlier round is put back, that round opens again and is finished first.
- Every fix is recorded with who did it and when.

### 4.6 A Purok with too few names

A Purok needs at least 4 names to win everything it is due: 2 Minor and 2 Major. The site warns the Admin which Puroks have fewer, so this is known before the raffle starts.

If a Purok runs out of names, its empty places can't be filled and are not given to another Purok. That round ends with fewer than 26 winners. A missed name can cause this too, so more than 4 names in each Purok is safer.

Close the list before the first draw. A name added late to a Purok that ran out of names would be the only one left to draw, so it would be sure to win.

## 5. How the draw stays fair

- The winner is picked when **Start** is pressed, on the laptop running the raffle, with the browser's secure random generator. The laptop picks, not the server, so the raffle doesn't stop when the venue's internet does.
- It is picked from everyone who can still win at that moment. One name is one chance.
- The picture shows the result. It doesn't decide it, and the winner's name passes on the wall like any other, so nobody can guess it early.
- There is no Stop, so nobody can time it.
- No page shows the name before the wall stops.
- Every draw is recorded. So is every Put back and Change to given.
- A missed prize goes back to the same Purok.

One thing follows from the rule that every Purok wins the same number: **someone in a Purok with few names has a better chance than someone in a Purok with many.** With 5 names, 2 of them win a Minor Prize. With 40 names, also 2. The Grand Prize works the same way by Group.

## 6. Pages

### 6.1 The raffle screen

A television studio: a curved LED wall, a polished floor and lights. It is the only thing guests see. It can also be opened by itself in a second window, or on another computer, where an Admin is signed in.

| Moment | On screen |
|---|---|
| Waiting | Event name and how many names are in the draw |
| Ready | Names on the wall and how many are in this draw |
| Spinning | Names on coloured tiles, in motion for 5 seconds |
| Called | The winner's tile opens until its colour fills the wall. The name, as large as the screen allows, with Purok, Group, the timer and "Please come forward" |
| Given | Congratulations, with every colour on |
| Missed | Time's up, or Not here when the Admin ended it early |

**Prizes are never named here.** No prize name, no item and no "winner 3 of 26", and the voice doesn't name one. Team pages do say Minor Prize, Major Prize and so on.

### 6.2 Presenting full screen

The Admin presses **Present full screen** on the Run page. A small dark strip of controls sits under the stage: the big button, **Not here** and **Leave full screen**. After a result it also has **Put back**, and **Change to given** after a miss, so a wrong press can be fixed without showing the hall the team pages. It hides itself after a few seconds and comes back when the mouse moves. If the browser refuses real full screen, the stage fills the window instead.

| Key | What it does |
|---|---|
| Space, right arrow, PageDown | The next step. A presentation clicker sends these. |
| Enter | Present: the prize is given |
| N | Not here |
| Esc | Leave full screen |

The same keys work on the Run page without full screen. Enter is the only key that gives a prize, so a clicker can't give one by accident.

### 6.3 Sign-in

Username and PIN. Wrong details give one message: "That username and PIN do not match." After signing in, an Admin lands on Run the raffle if there are names, otherwise on Names. An Encoder lands on Names.

A phone stays signed in for 14 days, so closing the browser doesn't matter. Five wrong tries lock that username on that connection for 5 minutes. Sixty wrong tries in an hour, from anywhere, lock it for connections that have never signed in to it, so sign in every phone and laptop before the event. One connection can ask the site 1,200 times a minute, which a whole hall doesn't reach.

**Forgot your sign-in?** Another Admin gives a new PIN on the Team page, so make two Admins. If no Admin can sign in, the owner opens the owner link again and chooses a new PIN. Nothing is erased.

### 6.4 Names

Where forms are typed in. Type the name, the Purok, the Group, press Enter, next form. The cursor returns to Name by itself.

- Live count, to check against the paper forms.
- Newest names on top, with who added them. Search, and filter by Purok and Group.
- A warning when a name is already on the list, or when the number isn't P1 to P13.
- Fix or remove. A person who has been drawn can't be removed until that draw is put back.
- Close the list. Once closed, only Admins can add or fix a name.
- **No internet:** names are kept on the phone and marked "Not sent yet". They are sent by themselves when the internet is back, even if the phone was locked or the page was closed and opened again.
- **Two Encoders, same name, same moment:** the first one is saved. The second Encoder is told who added it. Nothing disappears without a message.

### 6.5 Run the raffle

- A small view of what the hall sees, and the button for full screen.
- One large button that is always the next step: go to the round, Start, Present, Next name, finish the round. **Not here** sits beside it while a timer runs.
- How far each Purok and Group has got, and the warning about Puroks with too few names.
- Wild Card and General draw, once the Grand Prize is finished.
- Put a draw back, change to given, show the event name.
- **Every Admin can run the draw** from their own phone or laptop: Start, Present, Not here, Next name, Put back. Two Admins pressing at the same moment make one draw: the first press counts.
- **The presenting device has all the sound.** A device presents after **Present full screen**, or after the first click on the raffle screen (`#screen`). It does every other Admin's presses, and only it plays the sounds and the voice. The Run page on every Admin's device says who presents. A second device that presses Present full screen is asked first, because the sound moves there. Leaving full screen ends it.
- **Nobody presents:** the device that presses runs the raffle and makes the sound.
- **The presenting device stops answering** (closed, asleep, no internet): after 6 seconds the Admin who pressed is told, and can carry on from their own device. When the first one is back it gets the raffle and the sound again, between two draws. A prize it gave without internet still counts as given.
- When the Admin on the raffle device signs out, the raffle is free for the next Admin, except in the middle of a spin or a claim. Once draws exist, removing a name or moving it to another Purok is done on the raffle device.
- **All screens move together.** One Admin can press on a phone while a laptop shows the raffle screen. When another Admin device has the raffle open, the spin starts 1.5 seconds after the press, on every screen at the same moment. It still takes 5 seconds and stops on the name everywhere at once. Congratulations and the next name follow within about a second. With one device in use the spin starts at the press. Screens that show the raffle don't go dark.

### 6.6 Winners, Prizes, Team, Setup

- **Winners:** every draw with name, Purok, Group, prize, time and whether it was given or missed. Change to given, put back, mark as back in the hall, copy the list for a spreadsheet.
- **Prizes:** how many winners each Purok and Group has, and how many places are given and open.
- **Team:** add an Admin or an Encoder with a username and PIN, give a new PIN, remove a person. Shows how many names each one has typed, and, under the list, the address and a code to scan that opens the website on a phone.
- **Setup:** event name, claim time, sound effects, voice, volume with a test button and history. Clear the draws and keep the names, or start again with nothing, which keeps only the Admin who asked. Both need a typed word to confirm.

### 6.7 Practice names

For trying the raffle without real forms. **Add practice names** on the Names page adds 130 made-up names, 10 in each Purok. The button shows while some Purok is short of names. **Remove practice names**, at the top of the team pages, takes them all out, clears every draw made so far, and leaves typed names alone. **Take them out before the real raffle.**

## 7. Sound

All sound is made by the browser. It starts after the first click or key press.

| Moment | Sound |
|---|---|
| Spinning | Ticks that slow down and stop with the wall |
| Name called | A short rising chime, then the voice |
| Timer above 10 | One soft beep a second |
| Timer 10 to 1 | The voice counts down |
| Zero | The voice says "Time's up" |
| Given | Applause |

Effects and voice can be turned off separately.

## 8. Data

| Saved | Contains |
|---|---|
| People | Name, Purok, Group, added by, time, whether practice |
| Prizes | Winners for each Purok and Group |
| Draws | Person, round, called, given or missed, back in the hall, time, by whom |
| Team | Name, username, protected PIN, role |
| Live | What the raffle screen is showing now |
| History | What was done, with who and when |

- Everything is in one online database. Each device also keeps a copy of what it is allowed to see, and a list of what it has not sent yet.
- Changes reach the other devices in about 4 seconds.
- PINs are stored scrambled and never sent to any device.
- The server checks every request. An Encoder's phone never receives the winners, the history, the team or the draw on screen.
- Before "start again with nothing", the database keeps a spare copy.
- Reloading in the middle of a draw brings it back.
- Real names are never put in the code.

## 9. Design rules

- No Christmas look of any kind: no green with red or gold, stars, trees, lanterns or snow.
- Purok, P1 to P13, BUK, KAD, BIN and PNK appear exactly like that. They are never explained or renamed.
- The raffle screen may be a show, in full colour: blue, orange, pink, sky blue, violet and yellow. The team pages are light, plain and fast, and work on a phone.
- Short, plain words. No decoration that carries no information. No slogans.

## 10. It is finished when

1. 300 names can be typed in without touching the mouse.
2. The same name typed twice is caught.
3. An Encoder can't open an Admin page.
4. A whole raffle, run automatically many times, gives every Purok 2 Minor and 2 Major winners, with nobody winning twice.
5. Over many draws, everyone who can win is picked about equally often.
6. The wall spins for 5 seconds and the name it stops on is the name on record.
7. No prize is named on the raffle screen.
8. A 40-letter name fits.
9. Reloading in the middle of a draw brings it back.
10. The raffle keeps running on the laptop with the internet switched off, and everything is sent when it returns.
11. Ten phones typing at the same moment lose no name and save none twice.
12. An Encoder can't get past their role, even by sending their own requests to the server.
13. It works on an Android phone 360 wide, with the keyboard open.

## 11. An Encoder on an Android phone

1. Scan the code on the Admin's Team page, or open the website's address in Chrome. Nothing to install.
2. Sign in with the username and PIN the Admin made.
3. Type the name from the paper form and press **Next** on the keyboard. The keyboard closes.
4. Tap the Purok, tap the Group, tap **Add**. The form empties and the keyboard opens for the next name.
5. The name shows at the top of the list. "Not sent yet" beside it means the phone has no internet. Keep typing.

Chrome's menu has **Add to Home screen**, which puts the raffle on the phone like an app. iPhones work the same way in Safari.

## 12. Test it yourself

1. Open the owner link. Make the first Admin sign-in with your name, a username and a 6-digit PIN.
2. Open Team. Add one Encoder with another username and PIN.
3. On an Android phone, scan the code on the Team page. Sign in as the Encoder. You should see Names, and no raffle pages.
4. Type a few names, with their Purok and Group. They appear on the laptop in a few seconds. Type one of them again and see the warning.
5. Put the phone in airplane mode and type two names. They say "Not sent yet". Turn the internet back on and watch them arrive on the laptop.
6. On Names, press **Add practice names**, so every Purok has enough.
7. Open Run the raffle and press **Present full screen**.
8. Press Space to go to the Minor Prize, then Space again to Start. Wait 5 seconds. Press Enter to give the prize, then Space for the next one.
9. On another name, press N or let the timer run out. Press Esc. Open Winners and mark that person back in the hall.
10. Before the real day, press **Remove practice names**. That also clears every practice draw. Then remove any test names.

## 13. Decisions made for you

Say so if any of these is wrong.

1. A missed name doesn't count as one of the Purok's 2.
2. Wild Card and General draw open after the Grand Prize.
3. The raffle screen doesn't show "Minor Prize" either, only the names.
4. The winner is picked at Start.
5. The only roles are Admin and Encoder.
6. The laptop running the raffle picks the winner, so a lost internet connection never stops the show.
7. The website asks search engines not to list it.
