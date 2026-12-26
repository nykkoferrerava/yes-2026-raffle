# The rules, proved

The numbers for each Purok can be changed at any moment, also in the middle of a round. These two files prove that the raffle still works then, for **any numbers and any amount of names**, not only the ones somebody tried.

| File | What it is |
|---|---|
| `model.json` | The raffle as a list of steps: draw, present, miss, put back, change to given, change a number, and so on. |
| `raffle.py` | Asks the Z3 solver for a counterexample to each rule. `unsat` means that none exists. |
| `../prizes.test.mjs` | Checks that the real code takes exactly the steps in `model.json`. Part of `npm test`. |

## Run it

Python 3 and about 20 seconds. Z3 goes in a folder of its own, not in this project.

```
python3 -m venv /tmp/z3
/tmp/z3/bin/pip install z3-solver
/tmp/z3/bin/python tests/proof/raffle.py
```

Every line has to say `unsat`, except the ones that show a step can really happen, which say `sat`. A line that comes back wrong is marked `WRONG` and the script ends with 1.

## What is proved

For 13 Puroks and three prizes, with whole numbers of any size:

1. A Purok never has more winners of a prize than its number. This is the invariant: it is true at the start and stays true after every step.
2. No name is lost or counted twice.
3. The total moves by exactly what was typed, and what is left is the total minus the winners.
4. The names that can be drawn follow a changed number at once, and no other Purok or prize changes. Raising a number after its round ended opens the round again. Lowering the last open number to its winners closes it.
5. A round starts only when no earlier round can still be drawn.
6. While somebody can still win, a draw can start. Every draw makes this measure smaller: 2 for each name in the draw plus 1 for each name being called. It can't go below 0, so the raffle ends once the Admin stops changing things.
7. At the end every Purok has all its winners or has nobody left in the draw. With enough names it has exactly its numbers.
8. Nobody holds two prizes, whatever happens to everybody else.

## What is not proved here

- **That the code is the list of steps.** `prizes.test.mjs` checks it for every state that five small raffles can reach (the biggest have 3 Puroks, or 4 names, or numbers up to 3, never all three at once), and with random raffles at full size. That is strong evidence, but not a proof for every size. It also takes for granted that people of one Purok can change places, and so can Puroks. The random raffles don't.
- **That each pick is even.** `rules.test.mjs` measures that.
- **The Wild Card's own number.** Point 8 covers the Wild Card. Its number and its order are only checked in small raffles.
- **The screens, the timers and the internet.** Other tests cover those. When two devices cross each other, one lowering a number while the other draws, the number is read as the winners already drawn (`prizesFrom`). That step is in the list.
