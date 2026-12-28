// The places of the people. One function: a network in, places out. Nothing
// else knows how they are made, so later they can come from the server, or
// start from earlier ones.
//
//   await placePeople({ people: [id], lines }, { largest, signal })
//     -> { places: Map id -> { x, y }, ring: [{ x, y }], box: { x: [min, max], y: [min, max] }, unit }
//
// The same people and lines always give the same places, for everybody:
// starting places from the ids, a fixed order, a fixed number of rounds of
// ForceAtlas2. Then the circles are moved apart, each as if it had the largest
// size there can be (largest), so nobody has to move when the measure changes.
// People without any edge are on a ring around the others.
// 1 in these places is a pixel, in a drawing as large as box; largest, the
// radius of the largest circle, is multiplied by unit in networks with many
// people. No Meteor, no page: also used by the tests.
import iterate from 'graphology-layout-forceatlas2/iterate.js';
import helpers from 'graphology-layout-forceatlas2/helpers.js';
import webworker from 'graphology-layout-forceatlas2/webworker.js';

const ROUNDS = 500;
// With more people than this, in a worker: the page doesn't stop
const MANY = 150;
// Between two circles of the largest size
const GAP = 0.35;

const hash = function(text, seed) {
    let h = seed;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619) >>> 0;
    h ^= h >>> 15;
    h = Math.imul(h, 2246822507) >>> 0;
    h ^= h >>> 13;
    return (h >>> 0) / 4294967296;
};
const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const length = (x, y) => Math.sqrt(x * x + y * y);

// What graphology's ForceAtlas2 works on: ten numbers for a person (x, y, four
// of its own, mass, convergence, size, fixed), three for a pair (the places of
// the two in the list, and the weight)
const matrices = function(ids, lines) {
    const at = new Map(ids.map((id, i) => [id, i * 10]));
    const nodes = new Float32Array(ids.length * 10);
    ids.forEach((id, i) => nodes.set([hash(id, 2166136261) * 1000, hash(id, 84696351) * 1000, 0, 0, 0, 0, 1, 1, 1, 0], i * 10));
    // Both networks of a pair together
    const pairs = new Map();
    lines.forEach(function(line) {
        const key = JSON.stringify([line.source, line.target].sort());
        pairs.set(key, (pairs.get(key) || 0) + line.weight);
    });
    const keys = Array.from(pairs.keys()).sort(byText);
    const edges = new Float32Array(keys.length * 3);
    keys.forEach(function(key, i) {
        const [a, b] = JSON.parse(key).map(id => at.get(id));
        const weight = Math.sqrt(pairs.get(key));
        edges.set([a, b, weight], i * 3);
        nodes[a + 6] += weight;
        nodes[b + 6] += weight;
    });
    const settings = {
        linLogMode: false, outboundAttractionDistribution: false, adjustSizes: false, edgeWeightInfluence: 1,
        scalingRatio: 10, strongGravityMode: true, gravity: 0.05, slowDown: 1 + Math.log(ids.length || 1),
        barnesHutOptimize: ids.length > 2000, barnesHutTheta: 0.5
    };
    return { nodes, edges, settings };
};

const here = function({ nodes, edges, settings }) {
    for (let i = 0; i < ROUNDS; i++) iterate(settings, nodes, edges);
    return nodes;
};
// The package's own worker: one round for each message. (The package's
// "supervisor" goes on until it is stopped, so its places are never the same)
const inWorker = ({ nodes, edges, settings }, signal) => new Promise(function(resolve, reject) {
    const worker = helpers.createWorker(webworker);
    let left = ROUNDS;
    const stop = function(finish, value) {
        worker.terminate();
        if (signal) signal.removeEventListener('abort', stopped);
        finish(value);
    };
    const stopped = () => stop(reject, new Error('stopped'));
    if (signal) signal.addEventListener('abort', stopped);
    worker.onerror = event => stop(reject, new Error(event.message));
    worker.onmessage = function(event) {
        left -= 1;
        if (left) worker.postMessage({ settings, nodes: event.data.nodes }, [event.data.nodes]);
        else stop(resolve, new Float32Array(event.data.nodes));
    };
    worker.postMessage({ settings, nodes: nodes.buffer, edges: edges.buffer }, [nodes.buffer, edges.buffer]);
});

// Moves apart the circles that are nearer than least: a little at a time, in a
// fixed order. A grid of squares as large as least finds who is near. When
// there is no room for all, everything becomes a little larger.
const moveApart = function(points, least) {
    for (let round = 1; round <= 2000; round++) {
        if (round % 40 === 0) points.forEach(function(point) { point.x *= 1.04; point.y *= 1.04; });
        const squares = new Map();
        points.forEach(function(point, i) {
            const key = Math.floor(point.x / least) + ' ' + Math.floor(point.y / least);
            if (!squares.has(key)) squares.set(key, []);
            squares.get(key).push(i);
        });
        let moved = false;
        points.forEach(function(point, i) {
            const column = Math.floor(point.x / least);
            const row = Math.floor(point.y / least);
            for (let c = column - 1; c <= column + 1; c++) {
                for (let r = row - 1; r <= row + 1; r++) {
                    (squares.get(c + ' ' + r) || []).forEach(function(j) {
                        if (j <= i) return;
                        const other = points[j];
                        let dx = other.x - point.x;
                        let dy = other.y - point.y;
                        const far = length(dx, dy);
                        if (far >= least - 0.01) return;
                        // In the same place: one goes left, the other right
                        if (far < 0.001) { dx = 1; dy = 0; } else { dx /= far; dy /= far; }
                        const push = (least - far) / 2;
                        point.x -= dx * push; point.y -= dy * push;
                        other.x += dx * push; other.y += dy * push;
                        moved = true;
                    });
                }
            }
        });
        if (!moved) return;
    }
};

// The separate parts of the network, each a list of places in the list of
// people: the largest first
const partsOf = function(ids, lines) {
    const at = new Map(ids.map((id, i) => [id, i]));
    const first = ids.map((id, i) => i);
    const top = function(i) {
        while (first[i] !== i) { first[i] = first[first[i]]; i = first[i]; }
        return i;
    };
    lines.forEach(function(line) {
        const [a, b] = [top(at.get(line.source)), top(at.get(line.target))];
        first[Math.max(a, b)] = Math.min(a, b);
    });
    const parts = new Map();
    ids.forEach(function(id, i) {
        if (!parts.has(top(i))) parts.set(top(i), []);
        parts.get(top(i)).push(i);
    });
    return Array.from(parts.values()).sort((a, b) => b.length - a.length || a[0] - b[0]);
};
// ForceAtlas2 leaves the separate parts far from each other. Each comes nearer
// to the middle of the largest, until it is at this distance from the others
const bringNearer = function(points, parts, distance) {
    const [largest] = parts;
    const middleOf = part => ['x', 'y'].map(axis => part.reduce((sum, i) => sum + points[i][axis], 0) / part.length);
    const placed = largest.slice();
    const [x, y] = middleOf(largest);
    parts.slice(1).forEach(function(part) {
        const [partX, partY] = middleOf(part);
        const far = length(x - partX, y - partY) || 1;
        const step = { x: (x - partX) / far * distance / 4, y: (y - partY) / far * distance / 4 };
        const isNear = i => placed.some(j => length(points[i].x + step.x - points[j].x, points[i].y + step.y - points[j].y) < distance);
        for (let n = Math.floor(far / (distance / 4)); n > 0 && !part.some(isNear); n--) {
            part.forEach(function(i) { points[i].x += step.x; points[i].y += step.y; });
        }
        placed.push(...part);
    });
};

// The ring: a closed line around all the points, everywhere at the same
// distance from the outermost of them, so it follows the shape of the network
const ringAround = function(points, distance) {
    const STEPS = 180;
    const ring = [];
    for (let i = 0; i < STEPS; i++) {
        const angle = i / STEPS * 2 * Math.PI;
        const x = Math.cos(angle);
        const y = Math.sin(angle);
        const outermost = points.reduce((best, p) => (p.x * x + p.y * y > best.x * x + best.y * y ? p : best), points[0]);
        ring.push({ x: outermost.x + x * distance, y: outermost.y + y * distance });
    }
    return ring;
};
// count points on the ring, at the same distance along it. They start at the
// bottom
const alongRing = function(ring, count) {
    const steps = ring.map((p, i) => length(ring[(i + 1) % ring.length].x - p.x, ring[(i + 1) % ring.length].y - p.y));
    const whole = steps.reduce((sum, step) => sum + step, 0);
    const points = [];
    let i = Math.round(ring.length * 3 / 4) % ring.length;
    let before = 0;
    for (let n = 0; n < count; n++) {
        const wanted = (n + 0.5) / count * whole;
        while (before + steps[i] < wanted) { before += steps[i]; i = (i + 1) % ring.length; }
        const next = ring[(i + 1) % ring.length];
        const share = steps[i] ? (wanted - before) / steps[i] : 0;
        points.push({ x: ring[i].x + (next.x - ring[i].x) * share, y: ring[i].y + (next.y - ring[i].y) * share });
    }
    return points;
};

export async function placePeople({ people, lines }, { largest, signal }) {
    const withEdges = new Set();
    lines.forEach(line => withEdges.add(line.source).add(line.target));
    const ids = people.filter(id => withEdges.has(id)).sort(byText);
    const alone = people.filter(id => !withEdges.has(id)).sort(byText);
    // Smaller circles when there are many people, or the lines would not be seen
    const unit = Math.max(0.4, Math.min(1, Math.sqrt(60 / Math.max(1, ids.length))));
    const radius = largest * unit;
    const least = radius * 2 * (1 + GAP);
    let points = [];
    if (ids.length) {
        const input = matrices(ids, lines);
        const nodes = ids.length > MANY && typeof Worker !== 'undefined' ? await inWorker(input, signal) : here(input);
        points = ids.map((id, i) => ({ x: nodes[i * 10], y: nodes[i * 10 + 1] }));
        // ForceAtlas2 has no unit: the drawing is made as large as its circles
        // need, with this part of it filled by circles of the largest size
        const filled = 0.11 + 0.14 * Math.min(1, ids.length / 500);
        const parts = partsOf(ids, lines);
        const [largestPart] = parts;
        const middle = { x: 0, y: 0 };
        largestPart.forEach(function(i) { middle.x += points[i].x / largestPart.length; middle.y += points[i].y / largestPart.length; });
        const spread = Math.sqrt(largestPart.reduce((sum, i) => sum + Math.pow(points[i].x - middle.x, 2) + Math.pow(points[i].y - middle.y, 2), 0) / largestPart.length) || 1;
        // In a full disc the spread is its radius divided by the root of 2
        const scale = radius * Math.sqrt(largestPart.length / filled) / (spread * Math.SQRT2);
        points = points.map(p => ({ x: (p.x - middle.x) * scale, y: (p.y - middle.y) * scale }));
        moveApart(points, least);
        bringNearer(points, parts, least * 1.5);
        moveApart(points, least);
    }
    const places = new Map(ids.map((id, i) => [id, points[i]]));
    let ring = [];
    if (alone.length) {
        const room = least * 0.6;
        ring = ringAround(points.length ? points : [{ x: 0, y: 0 }], points.length ? radius * 2 : Math.max(room * 2, alone.length * room / Math.PI));
        alongRing(ring, alone.length).forEach((point, i) => places.set(alone[i], point));
    }
    const edge = function(axis) {
        const all = points.concat(ring).map(p => p[axis]);
        const low = all.reduce((a, b) => Math.min(a, b), Infinity);
        const high = all.reduce((a, b) => Math.max(a, b), -Infinity);
        const more = ring.length ? radius * 0.3 : radius;
        return all.length ? [low - more, high + more] : [-1, 1];
    };
    return { places, ring, box: { x: edge('x'), y: edge('y') }, unit };
}
