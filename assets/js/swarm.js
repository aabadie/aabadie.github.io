// Moves interchangeable robots along the tracks of a board without collisions.
// A robot claims the next node before it drives there. When two robots block
// each other they trade destinations by radio (the idea of the TSWAP algorithm),
// so nobody has to back up and nobody stays stuck.

/**
 * @typedef {{id: number, at: number, next: number, progress: number, heading: number,
 *   goal: number, wakeAt: number}} Robot
 * @typedef {{from: number, to: number, start: number, end: number}} Message
 *   from is a robot id, or GATEWAY for the radio module on the board
 */

export const GATEWAY = -1;
const SPEED = 5.5;
const TURN_RATE = 11;
const PACKET_SPEED = 36;
const TRADE_TIME = 0.35;

/** @param {number} a @returns {number} */
function wrapAngle(a) {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

export class Swarm {
  /**
   * @param {import("./board.js").Board} board
   * @param {number[]} starts one distinct node per robot
   * @param {{x: number, y: number}} gateway radio module position, in lattice units
   */
  constructor(board, starts, gateway) {
    this.board = board;
    this.gateway = gateway;
    this.time = 0;
    /** @type {Message[]} */
    this.messages = [];
    /** @type {Map<number, Robot>} */
    this.claims = new Map();
    /** @type {Map<number, Map<number, number>>} */
    this.distances = new Map();
    /** @type {Robot[]} */
    this.robots = starts.map((at, id) => ({ id, at, next: at, progress: 0, heading: 0, goal: at, wakeAt: 0 }));
    for (const robot of this.robots) {
      this.claims.set(robot.at, robot);
      this.distanceTo(robot.goal);
      const [first] = board.neighbors.get(robot.at) ?? [robot.at];
      robot.heading = this.angle(robot.at, first);
    }
  }

  /** @param {number} node @returns {{x: number, y: number}} */
  point(node) {
    return { x: node % this.board.cols, y: Math.floor(node / this.board.cols) };
  }

  /** @param {number} a @param {number} b @returns {number} */
  angle(a, b) {
    const p = this.point(a);
    const q = this.point(b);
    return Math.atan2(q.y - p.y, q.x - p.x);
  }

  /** @param {Robot} robot @returns {{x: number, y: number}} */
  position(robot) {
    const p = this.point(robot.at);
    const q = this.point(robot.next);
    return { x: p.x + (q.x - p.x) * robot.progress, y: p.y + (q.y - p.y) * robot.progress };
  }

  /** @param {number} goal @returns {Map<number, number>} hops from every node to the goal */
  distanceTo(goal) {
    const known = this.distances.get(goal);
    if (known) return known;
    const hops = new Map([[goal, 0]]);
    for (const [node, d] of hops) {
      for (const next of this.board.neighbors.get(node) ?? []) if (!hops.has(next)) hops.set(next, d + 1);
    }
    this.distances.set(goal, hops);
    return hops;
  }

  /** @param {number} node @param {number} goal @returns {number} next node on a shortest path */
  toward(node, goal) {
    const hops = this.distanceTo(goal);
    let best = node;
    for (const next of this.board.neighbors.get(node) ?? []) {
      if ((hops.get(next) ?? Infinity) < (hops.get(best) ?? Infinity)) best = next;
    }
    return best;
  }

  /** @returns {[Robot, Robot][]} radio links: neighbors in range, and enough others to join the whole swarm */
  radioLinks(range = 7) {
    const pairs = [];
    for (let i = 0; i < this.robots.length; i++) {
      for (let j = i + 1; j < this.robots.length; j++) {
        const p = this.position(this.robots[i]);
        const q = this.position(this.robots[j]);
        pairs.push({ i, j, d: Math.hypot(p.x - q.x, p.y - q.y) });
      }
    }
    pairs.sort((a, b) => a.d - b.d);
    const group = this.robots.map((_, i) => i);
    const degree = this.robots.map(() => 0);
    /** @type {[Robot, Robot][]} */
    const links = [];
    for (const { i, j, d } of pairs) {
      const bridges = group[i] !== group[j];
      if (!bridges && (d > range || degree[i] >= 3 || degree[j] >= 3)) continue;
      links.push([this.robots[i], this.robots[j]]);
      degree[i]++;
      degree[j]++;
      const [keep, merge] = [group[i], group[j]];
      group.forEach((g, k) => { if (g === merge) group[k] = keep; });
    }
    return links;
  }

  /** @param {{x: number, y: number}} target @returns {number[]} the closest track nodes, one per robot */
  nodesNear(target) {
    return [...this.board.neighbors.keys()]
      .map((node) => ({ node, d: Math.hypot(this.point(node).x - target.x, this.point(node).y - target.y) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, this.robots.length)
      .map(({ node }) => node);
  }

  /**
   * Gives every robot a goal. The radio module sends the order to the closest
   * robot, and the robots relay it. Each one leaves when the order reaches it.
   * @param {number[]} goals one distinct node per robot
   */
  send(goals) {
    this.distances = new Map();
    const waiting = new Set(this.robots);
    for (const goal of goals) {
      const hops = this.distanceTo(goal);
      let closest = /** @type {Robot | null} */ (null);
      for (const robot of waiting) {
        if (!closest || (hops.get(robot.next) ?? Infinity) < (hops.get(closest.next) ?? Infinity)) closest = robot;
      }
      if (!closest) break;
      closest.goal = goal;
      waiting.delete(closest);
    }

    this.messages = [];
    const links = this.radioLinks();
    const away = (/** @type {Robot} */ r) => Math.hypot(this.position(r).x - this.gateway.x, this.position(r).y - this.gateway.y);
    const first = this.robots.reduce((a, b) => (away(b) < away(a) ? b : a));
    const heard = new Set([first]);
    first.wakeAt = this.time + away(first) / PACKET_SPEED;
    this.messages.push({ from: GATEWAY, to: first.id, start: this.time, end: first.wakeAt });
    for (const robot of heard) {
      for (const [a, b] of links) {
        const other = a === robot ? b : b === robot ? a : null;
        if (!other || heard.has(other)) continue;
        const p = this.position(robot);
        const q = this.position(other);
        other.wakeAt = robot.wakeAt + 0.06 + Math.hypot(p.x - q.x, p.y - q.y) / PACKET_SPEED;
        this.messages.push({ from: robot.id, to: other.id, start: robot.wakeAt + 0.06, end: other.wakeAt });
        heard.add(other);
      }
    }
  }

  /** Puts every robot on its goal at once, for visitors who prefer no motion. */
  settle() {
    this.messages = [];
    this.claims.clear();
    for (const robot of this.robots) {
      Object.assign(robot, { at: robot.goal, next: robot.goal, progress: 0, wakeAt: 0 });
      this.claims.set(robot.at, robot);
    }
  }

  /** @param {Robot} a @param {Robot} b */
  announce(a, b) {
    this.messages.push({ from: a.id, to: b.id, start: this.time, end: this.time + TRADE_TIME });
    this.messages.push({ from: b.id, to: a.id, start: this.time, end: this.time + TRADE_TIME });
  }

  /** Claims the next node for a stopped robot, or trades goals with whoever blocks it. @param {Robot} robot */
  decide(robot) {
    if (robot.at === robot.goal) return;
    const next = this.toward(robot.at, robot.goal);
    const blocker = this.claims.get(next);
    if (!blocker) {
      robot.next = next;
      this.claims.set(next, robot);
      return;
    }
    if (blocker.next !== blocker.at || blocker.wakeAt > this.time) return;
    if (blocker.goal === blocker.at) {
      [robot.goal, blocker.goal] = [blocker.goal, robot.goal];
      this.announce(robot, blocker);
      return;
    }
    const ring = [robot];
    let current = /** @type {Robot | undefined} */ (blocker);
    while (current && current !== robot) {
      if (ring.includes(current) || current.next !== current.at || current.goal === current.at) return;
      ring.push(current);
      current = this.claims.get(this.toward(current.at, current.goal));
    }
    if (!current) return;
    const goals = ring.map((r) => r.goal);
    ring.forEach((r, i) => {
      const before = (i + ring.length - 1) % ring.length;
      r.goal = goals[before];
      if (i > 0) this.announce(ring[before], r);
    });
  }

  /** @param {number} dt seconds @returns {boolean} true while something still moves */
  step(dt) {
    this.time += dt;
    this.messages = this.messages.filter((m) => m.end > this.time);
    let busy = this.messages.length > 0;
    for (const robot of this.robots) {
      if (robot.next === robot.at && robot.wakeAt <= this.time) this.decide(robot);
      if (robot.next === robot.at) {
        if (robot.goal !== robot.at) busy = true;
        continue;
      }
      busy = true;
      const error = wrapAngle(this.angle(robot.at, robot.next) - robot.heading);
      robot.heading += Math.max(-TURN_RATE * dt, Math.min(TURN_RATE * dt, error));
      if (Math.abs(error) > 0.9) continue;
      const p = this.point(robot.at);
      const q = this.point(robot.next);
      robot.progress += (SPEED * Math.cos(error) * dt) / Math.hypot(p.x - q.x, p.y - q.y);
      if (robot.progress < 1) continue;
      this.claims.delete(robot.at);
      robot.at = robot.next;
      robot.progress = 0;
    }
    return busy;
  }
}
