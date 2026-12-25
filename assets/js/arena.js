// Draws the board and the robots on the home page, and handles clicks.

import { buildBoard } from "./board.js";
import { GATEWAY, Swarm } from "./swarm.js";

const COLOR = {
  track: "#1f8058", live: "#7fd8a9", gold: "#e3b341", hole: "#083a27",
  silk: "#f3faf5", chip: "#10231b", can: "#b9c7c0", signal: "#ff7a52",
};
const TAU = Math.PI * 2;

const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById("board"));
const button = /** @type {HTMLButtonElement} */ (document.getElementById("spread"));
const hint = /** @type {HTMLElement} */ (document.getElementById("board-hint"));
const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext("2d"));
const backdrop = document.createElement("canvas");
const still = matchMedia("(prefers-reduced-motion: reduce)");

let width = 0;
let height = 0;
let ratio = 1;
let unit = 0;
let left = 0;
let top = 0;
/** @type {import("./board.js").Board} */
let board;
/** @type {Swarm} */
let swarm;
/** @type {{x: number, y: number} | null} */
let target = null;
let frame = 0;
let last = 0;

/** @param {{x: number, y: number}} p @returns {{x: number, y: number}} canvas pixels */
const place = (p) => ({ x: left + p.x * unit, y: top + p.y * unit });
/** @param {number} node @returns {{x: number, y: number}} canvas pixels */
const spot = (node) => place({ x: node % board.cols, y: Math.floor(node / board.cols) });

/** @param {CanvasRenderingContext2D} c @param {number} x @param {number} y @param {number} r @param {string} color */
function disc(c, x, y, r, color) {
  c.fillStyle = color;
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  c.fill();
}

/** @param {CanvasRenderingContext2D} c @param {number} x @param {number} y @param {string} text */
function label(c, x, y, text) {
  c.fillStyle = COLOR.silk;
  c.font = `500 ${Math.max(9, unit * 0.42)}px Bricolage, sans-serif`;
  c.textAlign = "left";
  c.textBaseline = "alphabetic";
  c.fillText(text, x, y);
}

/** @param {CanvasRenderingContext2D} c @param {import("./board.js").Part} part */
function drawPart(c, part) {
  const { x, y } = place({ x: part.x - 0.5, y: part.y - 0.5 });
  const w = part.w * unit;
  const h = part.h * unit;
  c.strokeStyle = COLOR.silk;
  c.lineWidth = 1.25;
  if (part.kind === "chip") {
    c.fillStyle = COLOR.chip;
    c.beginPath();
    c.roundRect(x, y, w, h, unit * 0.12);
    c.fill();
    disc(c, x + unit * 0.5, y + unit * 0.5, unit * 0.13, "#3d5a4d");
    label(c, x + unit * 0.35, y + h - unit * 0.35, part.ref);
    return;
  }
  // The radio module: a bare antenna area on top, a metal can below.
  const antenna = unit * 1.5;
  c.fillStyle = "#0a4a31";
  c.fillRect(x, y, w, h);
  c.strokeRect(x, y, w, h);
  c.strokeStyle = COLOR.gold;
  c.lineWidth = Math.max(2, unit * 0.12);
  c.lineJoin = "miter";
  c.beginPath();
  const teeth = part.w * 2;
  const pace = (w - unit * 0.8) / teeth;
  c.moveTo(x + unit * 0.4, y + antenna);
  for (let i = 0; i <= teeth; i++) {
    const px = x + unit * 0.4 + i * pace;
    const high = i % 2 === 0;
    c.lineTo(px, y + (high ? unit * 0.35 : unit * 1.1));
    if (i < teeth) c.lineTo(px + pace, y + (high ? unit * 0.35 : unit * 1.1));
  }
  c.stroke();
  c.fillStyle = COLOR.can;
  c.beginPath();
  c.roundRect(x + unit * 0.25, y + antenna, w - unit * 0.5, h - antenna - unit * 0.25, unit * 0.12);
  c.fill();
  c.fillStyle = COLOR.chip;
  c.font = `500 ${Math.max(9, unit * 0.42)}px Bricolage, sans-serif`;
  c.fillText(part.ref, x + unit * 0.5, y + h - unit * 0.55);
}

/** Draws everything that never moves, once per layout. */
function drawBackdrop() {
  backdrop.width = canvas.width;
  backdrop.height = canvas.height;
  const c = /** @type {CanvasRenderingContext2D} */ (backdrop.getContext("2d"));
  c.setTransform(ratio, 0, 0, ratio, 0, 0);

  c.strokeStyle = COLOR.track;
  c.lineWidth = unit * 0.2;
  c.lineCap = "round";
  c.beginPath();
  for (const [a, b] of board.edges) {
    const p = spot(a);
    const q = spot(b);
    c.moveTo(p.x, p.y);
    c.lineTo(q.x, q.y);
  }
  c.stroke();

  for (const node of board.vias) {
    const p = spot(node);
    disc(c, p.x, p.y, unit * 0.2, COLOR.gold);
    disc(c, p.x, p.y, unit * 0.09, COLOR.hole);
  }
  c.fillStyle = COLOR.gold;
  for (const pin of board.pins) {
    const p = spot(pin.node);
    const long = unit * 0.62;
    const thick = unit * 0.34;
    const w = pin.dx ? long : thick;
    const h = pin.dy ? long : thick;
    c.fillRect(p.x - w / 2 + pin.dx * unit * 0.22, p.y - h / 2 + pin.dy * unit * 0.22, w, h);
  }
  for (const part of board.parts) drawPart(c, part);

  for (const passive of board.passives) {
    const p = spot(passive.a);
    const q = spot(passive.b);
    c.fillStyle = COLOR.gold;
    c.fillRect(p.x - unit * 0.25, p.y - unit * 0.32, unit * 0.75, unit * 0.64);
    c.fillRect(q.x - unit * 0.5, q.y - unit * 0.32, unit * 0.75, unit * 0.64);
    c.fillStyle = passive.kind === "resistor" ? COLOR.chip : "#b08a5b";
    c.fillRect(p.x + unit * 0.45, p.y - unit * 0.32, unit * 1.1, unit * 0.64);
    label(c, p.x + unit * 0.45, p.y - unit * 0.5, passive.ref);
  }

  const pinTop = spot(board.header[0]);
  const pinEnd = spot(board.header[board.header.length - 1]);
  c.strokeStyle = COLOR.silk;
  c.lineWidth = 1.25;
  c.strokeRect(pinTop.x - unit * 0.55, pinTop.y - unit * 0.55, unit * 1.1, pinEnd.y - pinTop.y + unit * 1.1);
  label(c, pinTop.x - unit * 0.5, pinTop.y - unit * 0.75, "J1");
  for (const node of board.header) {
    const p = spot(node);
    disc(c, p.x, p.y, unit * 0.36, COLOR.gold);
    disc(c, p.x, p.y, unit * 0.17, COLOR.hole);
  }
  for (const x of [0, board.cols - 1]) {
    for (const y of [0, board.rows - 1]) {
      const p = place({ x, y });
      disc(c, p.x, p.y, unit * 0.5, COLOR.gold);
      disc(c, p.x, p.y, unit * 0.3, COLOR.hole);
    }
  }
}

/** @param {number} id @returns {{x: number, y: number}} canvas pixels */
function radioPosition(id) {
  return place(id === GATEWAY ? swarm.gateway : swarm.position(swarm.robots[id]));
}

function drawRadio() {
  ctx.strokeStyle = COLOR.silk;
  ctx.lineWidth = 1.25;
  ctx.setLineDash([2, 5]);
  ctx.globalAlpha = 0.7;
  ctx.beginPath();
  for (const [a, b] of swarm.radioLinks()) {
    const p = place(swarm.position(a));
    const q = place(swarm.position(b));
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(q.x, q.y);
  }
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;

  for (const message of swarm.messages) {
    if (message.start > swarm.time) continue;
    const share = (swarm.time - message.start) / Math.max(0.001, message.end - message.start);
    const p = radioPosition(message.from);
    const q = radioPosition(message.to);
    const x = p.x + (q.x - p.x) * share;
    const y = p.y + (q.y - p.y) * share;
    ctx.strokeStyle = COLOR.signal;
    ctx.lineWidth = 2;
    ctx.globalAlpha = 0.9;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(x, y);
    ctx.stroke();
    ctx.globalAlpha = 1 - share;
    ctx.beginPath();
    ctx.arc(p.x, p.y, unit * (0.5 + share * 1.1), 0, TAU);
    ctx.stroke();
    ctx.globalAlpha = 1;
    disc(ctx, x, y, unit * 0.15, COLOR.signal);
  }
}

/** Lights up the tracks each robot still has to follow. */
function drawRoutes() {
  ctx.strokeStyle = COLOR.live;
  ctx.lineWidth = unit * 0.1;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  for (const robot of swarm.robots) {
    if (robot.wakeAt > swarm.time) continue;
    const start = place(swarm.position(robot));
    ctx.moveTo(start.x, start.y);
    let node = robot.next;
    ctx.lineTo(spot(node).x, spot(node).y);
    while (node !== robot.goal) {
      const next = swarm.toward(node, robot.goal);
      if (next === node) break;
      node = next;
      ctx.lineTo(spot(node).x, spot(node).y);
    }
  }
  ctx.stroke();
}

/** @param {import("./swarm.js").Robot} robot */
function drawRobot(robot) {
  const p = place(swarm.position(robot));
  const r = unit * 0.35;
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(robot.heading);
  ctx.fillStyle = "#04150e";
  ctx.beginPath();
  ctx.roundRect(-r * 0.75, -r * 1.3, r * 1.3, r * 0.5, r * 0.15);
  ctx.roundRect(-r * 0.75, r * 0.8, r * 1.3, r * 0.5, r * 0.15);
  ctx.fill();
  ctx.fillStyle = COLOR.silk;
  ctx.beginPath();
  ctx.moveTo(-r, -r * 0.8);
  ctx.lineTo(r * 0.6, -r * 0.8);
  ctx.quadraticCurveTo(r * 1.45, 0, r * 0.6, r * 0.8);
  ctx.lineTo(-r, r * 0.8);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = COLOR.chip;
  ctx.fillRect(-r * 0.65, -r * 0.35, r * 0.7, r * 0.7);
  disc(ctx, r * 0.6, 0, r * 0.24, robot.goal === robot.at ? COLOR.track : COLOR.signal);
  ctx.restore();
}

function draw() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(backdrop, 0, 0);
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  drawRoutes();
  if (target) {
    ctx.strokeStyle = COLOR.signal;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(target.x, target.y, unit * 0.55, 0, TAU);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      ctx.moveTo(target.x + dx * unit * 0.35, target.y + dy * unit * 0.35);
      ctx.lineTo(target.x + dx * unit * 0.85, target.y + dy * unit * 0.85);
    }
    ctx.stroke();
  }
  drawRadio();
  for (const robot of swarm.robots) drawRobot(robot);
}

/** @param {number} now */
function tick(now) {
  const dt = Math.min(0.033, (now - last) / 1000);
  last = now;
  const busy = swarm.step(dt);
  if (!busy) target = null;
  draw();
  frame = busy ? requestAnimationFrame(tick) : 0;
}

/** @param {number[]} goals */
function send(goals) {
  swarm.send(goals);
  if (still.matches) {
    swarm.settle();
    target = null;
    draw();
  } else if (!frame) {
    last = performance.now();
    frame = requestAnimationFrame(tick);
  }
}

/** @param {number} count @returns {number[]} track nodes far from each other */
function spreadNodes(count) {
  const nodes = [...board.neighbors.keys()];
  const chosen = [nodes[Math.floor(Math.random() * nodes.length)]];
  const gap = (/** @type {number} */ a, /** @type {number} */ b) =>
    Math.hypot((a % board.cols) - (b % board.cols), Math.floor(a / board.cols) - Math.floor(b / board.cols));
  while (chosen.length < count) {
    let best = -1;
    let bestGap = -1;
    for (const node of nodes) {
      const nearest = Math.min(...chosen.map((c) => gap(node, c))) * (0.75 + Math.random() * 0.25);
      if (nearest > bestGap && !chosen.includes(node)) {
        best = node;
        bestGap = nearest;
      }
    }
    chosen.push(best);
  }
  return chosen;
}

function layout() {
  const box = canvas.getBoundingClientRect();
  if (box.width === width && box.height === height) return;
  width = box.width;
  height = box.height;
  ratio = Math.min(devicePixelRatio || 1, 2);
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  unit = Math.max(21, Math.min(30, width / 44));
  const cols = Math.floor(width / unit);
  const rows = Math.floor(height / unit);
  left = (width - (cols - 1) * unit) / 2;
  top = (height - (rows - 1) * unit) / 2;
  board = buildBoard(cols, rows);
  const radio = board.parts.find((p) => p.kind === "radio") ?? board.parts[0];
  const gateway = { x: radio.x + (radio.w - 1) / 2, y: radio.y };
  const count = Math.max(6, Math.min(14, Math.round((cols * rows) / 50)));
  target = null;
  swarm = new Swarm(board, spreadNodes(count), gateway);
  drawBackdrop();
  draw();
}

layout();
button.hidden = false;
hint.hidden = false;
document.fonts.ready.then(() => {
  drawBackdrop();
  draw();
});

button.addEventListener("click", () => {
  target = null;
  send(spreadNodes(swarm.robots.length));
});
canvas.addEventListener("click", (event) => {
  target = { x: event.offsetX, y: event.offsetY };
  send(swarm.nodesNear({ x: (target.x - left) / unit, y: (target.y - top) / unit }));
});
new ResizeObserver(layout).observe(canvas);
