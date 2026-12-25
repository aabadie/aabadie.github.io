// Lays out a small circuit board on a lattice: parts first, then tracks routed
// around them. The tracks form one connected graph that the robots drive on.

/**
 * @typedef {{ref: string, kind: "chip"|"radio", x: number, y: number, w: number, h: number}} Part
 * @typedef {{node: number, dx: number, dy: number}} Pin
 * @typedef {{a: number, b: number, ref: string, kind: "resistor"|"capacitor"}} Passive
 * @typedef {{cols: number, rows: number, parts: Part[], pins: Pin[], passives: Passive[],
 *   header: number[], vias: number[], edges: [number, number][], neighbors: Map<number, number[]>}} Board
 */

const DIRECTIONS = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
const BEND_COST = [0, 0.5, 4, Infinity, Infinity];
const SHARED_NODE_COST = 5;
const COVERAGE = 2.3;

/** @param {number} seed @returns {() => number} */
export function randomSource(seed) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** @param {number} cols @param {number} rows @returns {Part[]} */
function placeParts(cols, rows) {
  const middle = (/** @type {number} */ h) => Math.round((rows - h) / 2);
  if (cols < 24) {
    return [
      { ref: "U1", kind: "chip", x: Math.round(cols * 0.24), y: middle(3), w: 3, h: 3 },
      { ref: "U2", kind: "radio", x: cols - 5, y: 1, w: 3, h: 4 },
    ];
  }
  const parts = [
    { ref: "U1", kind: "chip", x: Math.round(cols * 0.27), y: middle(5), w: 5, h: 5 },
    { ref: "U2", kind: "radio", x: Math.round(cols * 0.83), y: 2, w: 4, h: 6 },
  ];
  if (cols >= 34) {
    parts.push({ ref: "U3", kind: "chip", x: Math.round(cols * 0.56), y: rows - 6, w: 4, h: 3 });
  }
  return /** @type {Part[]} */ (parts);
}

/** Smallest-first queue of search states. */
class Queue {
  constructor() {
    /** @type {[number, number][]} */
    this.items = [];
  }

  /** @param {number} cost @param {number} state */
  push(cost, state) {
    const items = this.items;
    let i = items.push([cost, state]) - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (items[parent][0] <= items[i][0]) break;
      [items[parent], items[i]] = [items[i], items[parent]];
      i = parent;
    }
  }

  /** @returns {[number, number] | undefined} */
  pop() {
    const items = this.items;
    const top = items[0];
    const end = items.pop();
    if (items.length === 0 || end === undefined) return top;
    items[0] = end;
    let i = 0;
    for (;;) {
      const left = 2 * i + 1;
      if (left >= items.length) break;
      const right = left + 1;
      const child = right < items.length && items[right][0] < items[left][0] ? right : left;
      if (items[i][0] <= items[child][0]) break;
      [items[child], items[i]] = [items[i], items[child]];
      i = child;
    }
    return top;
  }
}

/** @param {number} cols @param {number} rows @param {number} seed @returns {Board} */
export function buildBoard(cols, rows, seed = 7) {
  const random = randomSource(seed);
  const parts = placeParts(cols, rows);
  /** @type {Set<number>} */
  const blocked = new Set();
  /** @type {Map<number, Set<number>>} */
  const links = new Map();
  /** @type {Pin[]} */
  const pins = [];
  /** @type {Passive[]} */
  const passives = [];
  /** @type {number[]} */
  const vias = [];

  const id = (/** @type {number} */ x, /** @type {number} */ y) => y * cols + x;
  const inside = (/** @type {number} */ x, /** @type {number} */ y) => x >= 0 && y >= 0 && x < cols && y < rows;
  const linked = (/** @type {number} */ a, /** @type {number} */ b) => links.get(a)?.has(b) ?? false;

  for (const part of parts) {
    for (let y = part.y; y < part.y + part.h; y++) {
      for (let x = part.x; x < part.x + part.w; x++) blocked.add(id(x, y));
    }
  }
  // Mounting holes sit in the corners.
  for (const [x, y] of [[0, 0], [cols - 1, 0], [0, rows - 1], [cols - 1, rows - 1]]) blocked.add(id(x, y));

  /** @param {string} ref @param {"left"|"right"|"top"|"bottom"} side @returns {number[]} */
  const side = (ref, side) => {
    const part = parts.find((p) => p.ref === ref);
    if (!part) return [];
    const upright = side === "left" || side === "right";
    const nodes = [];
    for (let i = 0; i < (upright ? part.h : part.w); i++) {
      const x = side === "left" ? part.x - 1 : side === "right" ? part.x + part.w : part.x + i;
      const y = side === "top" ? part.y - 1 : side === "bottom" ? part.y + part.h : part.y + i;
      if (!inside(x, y)) continue;
      const node = id(x, y);
      pins.push({
        node,
        dx: side === "left" ? 1 : side === "right" ? -1 : 0,
        dy: side === "top" ? 1 : side === "bottom" ? -1 : 0,
      });
      nodes.push(node);
    }
    return nodes;
  };

  /**
   * Finds the cheapest track from a node to any accepted node, with 45 degree
   * bends and no two diagonals crossing, then adds it to the board.
   * @param {number} from @param {(node: number) => boolean} accept @returns {boolean}
   */
  const route = (from, accept) => {
    const best = new Float64Array(cols * rows * 9).fill(Infinity);
    const previous = new Int32Array(cols * rows * 9).fill(-1);
    const queue = new Queue();
    best[from * 9 + 8] = 0;
    queue.push(0, from * 9 + 8);
    for (let item = queue.pop(); item; item = queue.pop()) {
      const [cost, state] = item;
      if (cost > best[state]) continue;
      const node = Math.floor(state / 9);
      const heading = state % 9;
      if (node !== from && accept(node)) {
        for (let s = state; previous[s] >= 0; s = previous[s]) {
          const a = Math.floor(s / 9);
          const b = Math.floor(previous[s] / 9);
          links.set(a, (links.get(a) ?? new Set()).add(b));
          links.set(b, (links.get(b) ?? new Set()).add(a));
        }
        return true;
      }
      const x = node % cols;
      const y = Math.floor(node / cols);
      DIRECTIONS.forEach(([dx, dy], direction) => {
        if (!inside(x + dx, y + dy)) return;
        const next = id(x + dx, y + dy);
        if (blocked.has(next)) return;
        if (dx && dy && linked(id(x + dx, y), id(x, y + dy))) return;
        const turn = Math.abs(heading - direction);
        const bend = heading === 8 ? 0 : BEND_COST[Math.min(turn, 8 - turn)];
        const shared = links.has(next) && !accept(next) ? SHARED_NODE_COST : 0;
        const total = cost + Math.hypot(dx, dy) + bend + shared;
        const target = next * 9 + direction;
        if (total < best[target]) {
          best[target] = total;
          previous[target] = state;
          queue.push(total, target);
        }
      });
    }
    return false;
  };

  /** @param {number[]} from @param {number[]} to */
  const bus = (from, to) => {
    for (let i = 0; i < Math.min(from.length, to.length); i++) route(from[i], (n) => n === to[i]);
  };

  const headerSize = Math.min(rows - 4, 8);
  const headerTop = Math.floor((rows - headerSize) / 2);
  const header = Array.from({ length: headerSize }, (_, i) => id(1, headerTop + i));

  const u1 = { left: side("U1", "left"), right: side("U1", "right"), top: side("U1", "top"), bottom: side("U1", "bottom") };
  const u2 = { left: side("U2", "left"), bottom: side("U2", "bottom") };
  const u3 = { top: side("U3", "top"), bottom: side("U3", "bottom") };
  const offset = Math.max(0, Math.floor((header.length - u1.left.length) / 2));
  bus(header.slice(offset), u1.left);
  bus(u1.right, u2.left);
  bus(u1.bottom.slice().reverse(), u3.bottom);
  bus(u3.top.slice().reverse(), u2.bottom);

  /** @param {number} node @returns {number} */
  const distanceToTrack = (node) => {
    let nearest = Infinity;
    for (const other of links.keys()) {
      nearest = Math.min(nearest, Math.hypot((node % cols) - (other % cols), Math.floor(node / cols) - Math.floor(other / cols)));
    }
    return nearest;
  };

  /** @returns {Set<number>} nodes reachable from the header */
  const network = () => {
    const seen = new Set([header[offset]]);
    for (const node of seen) for (const next of links.get(node) ?? []) seen.add(next);
    return seen;
  };

  /** @param {number} node */
  const join = (node) => {
    const main = network();
    if (!main.has(node)) route(node, (n) => main.has(n));
  };

  for (const node of [...header, ...pins.map((p) => p.node)]) join(node);

  // Fill the bare areas, sometimes with a passive part, sometimes with a via.
  const free = Array.from({ length: cols * rows }, (_, n) => n)
    .filter((n) => !blocked.has(n))
    .map((n) => ({ n, order: random() }))
    .sort((a, b) => a.order - b.order);
  for (const { n } of free) {
    if (distanceToTrack(n) <= COVERAGE) continue;
    const x = n % cols;
    const y = Math.floor(n / cols);
    const other = inside(x + 2, y) ? id(x + 2, y) : -1;
    const body = id(x + 1, y);
    const roomy = y > 0 && other >= 0 && [other, body].every((m) => !blocked.has(m) && !links.has(m));
    if (roomy && random() < 0.65) {
      blocked.add(body);
      const kind = random() < 0.5 ? "resistor" : "capacitor";
      const count = passives.filter((p) => p.kind === kind).length + 1;
      passives.push({ a: n, b: other, kind, ref: `${kind === "resistor" ? "R" : "C"}${count}` });
      join(n);
      join(other);
    } else {
      vias.push(n);
      join(n);
    }
  }

  const main = network();
  /** @type {Map<number, number[]>} */
  const neighbors = new Map();
  /** @type {[number, number][]} */
  const edges = [];
  for (const node of main) {
    const around = [...(links.get(node) ?? [])];
    neighbors.set(node, around);
    for (const other of around) if (node < other) edges.push([node, other]);
    if (around.length > 2) vias.push(node);
  }
  return { cols, rows, parts, pins, passives, header, vias, edges, neighbors };
}
