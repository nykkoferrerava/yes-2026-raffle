// How a spin moves. The stage and the sound both read this, so they slow down together and stop at the same moment.
export const SPIN = 5000; // from Start to the winner, in milliseconds
const speed = u => (u < .1 ? (u / .1) ** 2 * (3 - 2 * u / .1) : u < .36 ? 1 : (1 - (u - .36) / .64) ** 1.25); // gets going, runs, then slows for the last 3 seconds, still moving until the very end
const N = 500, far = [0]; for (let i = 1; i <= N; i++) far.push(far[i - 1] + speed((i - .5) / N));
// u: how much of the time has passed, 0 to 1. Gives how much of the way is done, 0 to 1.
export const travel = u => { const x = Math.min(1, Math.max(0, u)) * N, i = Math.min(N - 1, Math.floor(x)); return (far[i] + (far[i + 1] - far[i]) * (x - i)) / far[N]; };
export const pace = u => (u <= 0 || u >= 1 ? 0 : speed(u)); // how fast it is going, 0 to 1
// The moments (0 to 1) at which each of n names goes past.
export const ticks = n => { const out = []; let k = 1; for (let i = 1; i <= N && k <= n; i++) while (k <= n && far[i] / far[N] >= k / n - 1e-9) { out.push(i / N); k++; } return out; };
