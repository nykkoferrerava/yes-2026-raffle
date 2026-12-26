"""Proves the rules of the raffle for ANY prize numbers and ANY amount of names, with the Z3 solver.

    python raffle.py                 checks everything, exits with 1 if anything fails
    python raffle.py other.json      the same with another list of steps, to see that a wrong one is caught

How a proof works here: Z3 is asked for a counterexample. "unsat" means that none exists, for whole numbers of any size.
The steps come from model.json. prizes.test.mjs checks that the real code takes exactly those steps.
"""
import json, sys, time
from pathlib import Path
from z3 import And, Bool, EnumSort, Const, Consts, If, Implies, Int, Not, Or, Solver, Sum, sat, unsat, get_version_string

MODEL = json.loads(Path(sys.argv[1] if len(sys.argv) > 1 else Path(__file__).with_name('model.json')).read_text())
PRIZES, PUROKS = ['Minor', 'Major', 'Grand'], range(13)
ROUNDS = range(len(PRIZES))
failed, asked, began = [], 0, time.time()


def ask(want, name, *facts):
    global asked
    s = Solver(); s.set('timeout', 120000); s.add(*facts); got = s.check(); asked += 1
    if got != want: failed.append(name)
    print(f"  {str(got):6} {'' if got == want else f'(expected {want})  WRONG  '}{name}")


def prove(name, facts, claim): ask(unsat, name, *facts, Not(claim))   # no counterexample exists
def possible(name, *facts): ask(sat, name, *facts)                    # the step can really happen, so the proofs about it are not empty


# ---------------------------------------------------------------- the raffle, counted per Purok

class State:
    """One moment. x['in'][k], x['away'][k], and x['called'][c][k] and so on for prize c and Purok k."""
    def __init__(self, tag):
        one = lambda n: [Int(f'{tag}_{n}_P{k + 1}') for k in PUROKS]
        self.x = {'in': one('in'), 'away': one('away')}
        for n in ('number', 'called', 'given', 'missed'): self.x[n] = [one(f'{n}_{p}') for p in PRIZES]
    def __getitem__(self, n): return self.x[n]


def won(s, c, k): return s['called'][c][k] + s['given'][c][k]
def is_open(s, c, k): return s['number'][c][k] > won(s, c, k)
def pool(s, c, k): return And(s['in'][k] > 0, is_open(s, c, k))         # somebody of Purok k can win prize c
def any_pool(s, c): return Or([pool(s, c, k) for k in PUROKS])
def current(s): return If(any_pool(s, 0), 0, If(any_pool(s, 1), 1, If(any_pool(s, 2), 2, 3)))   # the code's own current(); 3 = none
def can_win(s, c): return Sum([If(is_open(s, c, k), s['in'][k], 0) for k in PUROKS])            # names in the draw for prize c
def total(s, c): return Sum(s['number'][c])                                                      # the code's progress().total
def left(s, c): return Sum([If(is_open(s, c, k), s['number'][c][k] - won(s, c, k), 0) for k in PUROKS])   # the code's progress().left
def names(s, k): return s['in'][k] + s['away'][k] + Sum([won(s, c, k) + s['missed'][c][k] for c in ROUNDS])
def measure(s): return 2 * Sum(s['in']) + Sum([s['called'][c][k] for c in ROUNDS for k in PUROKS])

counts_ok = lambda s: And([s[n][k] >= 0 for n in ('in', 'away') for k in PUROKS] + [s[n][c][k] >= 0 for n in ('number', 'called', 'given', 'missed') for c in ROUNDS for k in PUROKS])
never_more = lambda s: And([won(s, c, k) <= s['number'][c][k] for c in ROUNDS for k in PUROKS])
always = lambda s: And(counts_ok(s), never_more(s))                     # the inductive invariant

a, b, j, v = State('a'), State('b'), Int('purok'), Int('typed')          # before, after, the Purok it happens to, the number typed
here = And(j >= 0, j < len(PUROKS))
at = lambda f: Or([And(j == k, f(k)) for k in PUROKS])                   # f holds for Purok j


def step(name, c):
    """What has to be true before and after one step of prize c in Purok j."""
    t, does = MODEL['counts'][name], MODEL['counts'][name]['does']
    need = {'open': lambda: at(lambda k: is_open(a, c, k)), 'turn': lambda: And([Not(any_pool(a, e)) for e in range(c)]), 'over': lambda: And([Not(any_pool(a, e)) for e in ROUNDS]),
            **{n: (lambda n=n: at(lambda k: a[n][k] > 0)) for n in ('in', 'away')}, **{n: (lambda n=n: at(lambda k: a[n][c][k] > 0)) for n in ('called', 'given', 'missed')}}
    add = lambda n, on, k: If(And(on, j == k), does.get(n, 0), 0)
    f = [here] + [need[n]() for n in t['needs']]
    for k in PUROKS:
        f += [b[n][k] == a[n][k] + add(n, True, k) for n in ('in', 'away')]
        for e in ROUNDS:
            f += [b[n][e][k] == a[n][e][k] + add(n, e == c, k) for n in ('called', 'given', 'missed')]
            was, now, mine = a['number'][e][k], b['number'][e][k], And(e == c, j == k)
            if t.get('number') == 'typed': f += [Implies(mine, And(now == v, v >= won(a, e, k))), Implies(Not(mine), now == was)]
            elif t.get('number') == 'kept': f += [now == If(And(mine, won(b, e, k) > was), won(b, e, k), was)]
            else: f += [now == was]
    return f


each = lambda names: [(n, c, step(n, c)) for n in names for c in ROUNDS]
STEPS = each(MODEL['counts'])
print(f'Z3 {get_version_string()}, {len(PUROKS)} Puroks, {len(PRIZES)} prizes, any numbers, any amount of names\n')

print('Every step can happen (sat), so nothing below is proved about an impossible step')
for n, c, f in STEPS: possible(f'{PRIZES[c]}: {n}', always(a), *f)

print('\n1. Never more winners in a Purok than its number, and no count goes wrong')
start = And(counts_ok(a), *[a[n][c][k] == 0 for n in ('called', 'given', 'missed') for c in ROUNDS for k in PUROKS], *[a['away'][k] == 0 for k in PUROKS])
prove('true at the start, whatever the numbers and names', [start], always(a))
for n, c, f in STEPS: prove(f'{PRIZES[c]}: still true after "{n}"', [always(a), *f], always(b))

print('\n2. Nobody is lost or counted twice: the names of a Purok only change when one is added or removed')
for n, c, f in STEPS:
    extra = {'add a name': 1, 'remove a name': -1}.get(n, 0)
    prove(f'{PRIZES[c]}: "{n}"', [always(a), *f], And([names(b, k) == names(a, k) + If(j == k, extra, 0) for k in PUROKS]))

print('\n3. The totals: what is left is the total minus the winners, and a changed number changes both by the same')
for c in ROUNDS:
    f, old = step('change the number', c), Sum([If(j == k, a['number'][c][k], 0) for k in PUROKS])
    prove(f'{PRIZES[c]}: left = total - winners', [always(a)], left(a, c) == total(a, c) - Sum([won(a, c, k) for k in PUROKS]))
    prove(f'{PRIZES[c]}: the total moves by exactly what was typed', [always(a), *f], total(b, c) - total(a, c) == v - old)
    prove(f'{PRIZES[c]}: left moves by exactly what was typed', [always(a), *f], left(b, c) - left(a, c) == v - old)

print('\n4. The names that can be drawn follow a changed number at once, and nothing else changes')
for c in ROUNDS:
    f, old = step('change the number', c), Sum([If(j == k, a['number'][c][k], 0) for k in PUROKS])
    mine, w = Sum([If(j == k, a['in'][k], 0) for k in PUROKS]), Sum([If(j == k, won(a, c, k), 0) for k in PUROKS])
    prove(f'{PRIZES[c]}: names in the draw = before, without this Purok if it was open, with it if it is open now', [always(a), *f], can_win(b, c) == can_win(a, c) - If(old > w, mine, 0) + If(v > w, mine, 0))
    prove(f'{PRIZES[c]}: every other Purok and prize stays the same', [always(a), *f], And([pool(b, e, k) == pool(a, e, k) for e in ROUNDS for k in PUROKS if e != c] + [Implies(j != k, pool(b, c, k) == pool(a, c, k)) for k in PUROKS]))
    prove(f'{PRIZES[c]}: raising a number after the round ended opens it again, before any later round', [always(a), *f, v > old, mine > 0], And(any_pool(b, c), current(b) <= c))
    prove(f'{PRIZES[c]}: lowering the last open number to its winners closes the round', [always(a), *f, v == w, *[Implies(j != k, Not(pool(a, c, k))) for k in PUROKS]], And(Not(any_pool(b, c)), current(b) != c))

print('\n5. The order of the rounds')
for c in ROUNDS:
    prove(f'{PRIZES[c]}: starts only when no earlier round can still be drawn', [always(a), *step('draw', c)], And([Not(any_pool(a, e)) for e in range(c)]))
    prove(f'{PRIZES[c]}: that is exactly when the code calls it the current round', [always(a)], (current(a) == c) == And(any_pool(a, c), *[Not(any_pool(a, e)) for e in range(c)]))

print('\n6. It never sticks, and it always ends')
can_draw = Or([And(pool(a, c, k), *[Not(any_pool(a, e)) for e in range(c)]) for c in ROUNDS for k in PUROKS])
prove('while anybody can still win anything, some draw can start', [always(a), Or([any_pool(a, c) for c in ROUNDS])], can_draw)
prove('the measure, 2 for each name in the draw and 1 for each being called, is never below 0', [always(a)], measure(a) >= 0)
for n, c, f in each(MODEL['raffle']): prove(f'{PRIZES[c]}: "{n}" makes the measure smaller', [always(a), *f], measure(b) < measure(a))

print('\n7. At the end, with nobody being called and no round open')
end = [always(a), *[Not(any_pool(a, c)) for c in ROUNDS], *[a['called'][c][k] == 0 for c in ROUNDS for k in PUROKS]]
prove('every Purok has all its winners, or has nobody left in the draw', end, And([Or(a['in'][k] == 0, And([a['given'][c][k] == a['number'][c][k] for c in ROUNDS])) for k in PUROKS]))
enough = lambda k: names(a, k) - a['away'][k] - Sum([a['missed'][c][k] for c in ROUNDS]) >= Sum([a['number'][c][k] for c in ROUNDS])
prove('a Purok with enough names (without those who missed or went away) has exactly its number of each prize', end, And([Implies(enough(k), And([a['given'][c][k] == a['number'][c][k] for c in ROUNDS])) for k in PUROKS]))
possible('such an end exists', *end, *[And(enough(k), a['number'][0][k] > 0) for k in PUROKS])

# ---------------------------------------------------------------- one person, any person

print('\n8. Nobody wins twice: one person, whatever happens to everybody else')
_, (none, called, given, missed, back) = EnumSort('Result', ['none', 'called', 'given', 'missed', 'back'])
R = {str(r): r for r in (none, called, given, missed, back)}
first, wild, first2, wild2 = Consts('first wild first2 wild2', none.sort())
held = lambda f, w: If(Or(f == called, f == given), 1, 0) + If(Or(w == called, w == given), 1, 0)
once = lambda f, w: And(held(f, w) <= 1, w != back, Implies(f == called, w == none))
IN, CALLED, WON, MISSED, BACK, OUT = range(6)
def seen(f, w):   # the code's stateMap(): the first draw, then the Wild Card on top of it
    now = If(f == none, IN, If(f == given, WON, If(f == called, CALLED, If(f == back, BACK, MISSED))))
    return If(Or(now == WON, w == none), now, If(w == given, WON, If(w == called, CALLED, OUT)))
def moves(name):
    t = MODEL['person'][name]
    return [Or([x == R[r] for r in t['when'][n]]) for n, x in (('first', first), ('wild', wild)) if n in t['when']] + [first2 == R[t['then']['first']] if 'first' in t['then'] else first2 == first, wild2 == R[t['then']['wild']] if 'wild' in t['then'] else wild2 == wild]
prove('true for a name nobody has drawn', [first == none, wild == none], once(first, wild))
for n in MODEL['person']:
    possible(f'"{n}" can happen', once(first, wild), *moves(n))
    prove(f'still true after "{n}"', [once(first, wild), *moves(n)], once(first2, wild2))
prove('only someone who holds nothing is in the draw or can get the Wild Card', [once(first, wild), Or(seen(first, wild) == IN, seen(first, wild) == BACK)], held(first, wild) == 0)
prove('the code counts someone as a winner exactly when they were given a prize', [once(first, wild)], (seen(first, wild) == WON) == Or(first == given, wild == given))
for n, s in (('draw', IN), ('wild draw', BACK)): prove(f'"{n}" is for exactly the people the code offers', [once(first, wild)], And([Or([x == R[r] for r in MODEL['person'][n]['when'][m]]) for m, x in (('first', first), ('wild', wild))]) == (seen(first, wild) == s))

print(f'\n{asked} questions in {time.time() - began:.1f} s. ' + (f'{len(failed)} WRONG:\n  ' + '\n  '.join(failed) if failed else 'Every one came back as it should: the rules are proved.'))
sys.exit(1 if failed else 0)
