// Run with: node --test tests/swarm.test.mjs

import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBoard, randomSource } from "../assets/js/board.js";
import { Swarm } from "../assets/js/swarm.js";

const SIZES = [[15, 11], [17, 10], [26, 14], [36, 15], [44, 17], [64, 16], [85, 16]];

for (const [cols, rows] of SIZES) {
  test(`${cols}x${rows}: tracks are connected and reach every area`, () => {
    const board = buildBoard(cols, rows);
    const nodes = [...board.neighbors.keys()];
    const seen = new Set([nodes[0]]);
    for (const node of seen) for (const next of board.neighbors.get(node)) seen.add(next);
    assert.equal(seen.size, nodes.length);
    for (const pin of board.pins) assert.ok(seen.has(pin.node), `pin ${pin.node} has no track`);
    for (let n = 0; n < cols * rows; n++) {
      const x = n % cols;
      const y = Math.floor(n / cols);
      const near = Math.min(...nodes.map((m) => Math.hypot(x - (m % cols), y - Math.floor(m / cols))));
      assert.ok(near <= 4, `no track near ${x},${y}`);
    }
  });

  test(`${cols}x${rows}: robots reach every order without touching`, () => {
    const board = buildBoard(cols, rows);
    const random = randomSource(cols);
    const nodes = [...board.neighbors.keys()];
    const count = Math.max(6, Math.min(14, Math.round((cols * rows) / 50)));
    const starts = nodes.map((n) => ({ n, o: random() })).sort((a, b) => a.o - b.o).slice(0, count).map(({ n }) => n);
    const swarm = new Swarm(board, starts, { x: cols - 3, y: 1 });
    for (let order = 0; order < 40; order++) {
      const goals = swarm.nodesNear({ x: random() * cols, y: random() * rows });
      swarm.send(goals);
      // Every other order is interrupted by the next one.
      const limit = order % 2 ? 60 : 60 * 60;
      let frames = 0;
      while (swarm.step(1 / 60) && frames < limit) {
        frames++;
        const points = swarm.robots.map((r) => swarm.position(r));
        points.forEach((p, i) => points.slice(i + 1).forEach((q) => {
          assert.ok(Math.hypot(p.x - q.x, p.y - q.y) > 0.68, "two robots overlap");
        }));
      }
      if (order % 2) continue;
      assert.ok(frames < limit, "the robots got stuck");
      assert.deepEqual(swarm.robots.map((r) => r.at).sort(), [...goals].sort());
    }
  });
}
