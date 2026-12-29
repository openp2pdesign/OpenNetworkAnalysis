// The drawing of a network, with sigma.js. It gets everything: the network,
// the places, the look (colours and sizes) and the texts. Nothing is global,
// and there are no ids: there can be more than one drawing in a page.
//
//   const drawing = createDrawing(element, { people: [{ id, name }], lines, placed, look, words, font, onChoose })
//   drawing.show({ network, looks, chosen })   network: 'all', 'discussions' or 'changes';
//                                              looks: peopleLook() of appearance.js;
//                                              chosen: null, { person: id } or { line: id }
//   drawing.setRoom({ left, top, right, bottom })   what is over the drawing, in pixels: Fit leaves it free
//   drawing.zoomIn(), zoomOut(), fit(), stop()
//   drawing.pixelOfPerson(id), pixelOfLine(id, share), pixelOf({ x, y }), pointAt({ x, y })
//                                              from the drawing to the pixels of the element, and back: for
//                                              what will be put over it later (discussions)
//   drawing.names()                            the names written now, with their pixels
import Graph from 'graphology';
import Sigma from 'sigma';
import { pathCurved, extremityArrow, layerDashed } from 'sigma/rendering';
import { layerBorder } from '@sigma/node-border';
import { isIn, touches } from './data.js';
import { widthOf } from './appearance.js';
import { chooseNames } from './names.js';

const TRANSPARENT = 'rgba(0,0,0,0)';
const LONGEST_NAME = 20;
const shorten = name => (name.length > LONGEST_NAME ? name.slice(0, LONGEST_NAME - 1) + '…' : name);

export function createDrawing(root, { people, lines, placed, look, words, font, onChoose, covers = () => [] }) {
    const { places, ring, box, unit } = placed;
    const add = function(parent, tag, className) {
        const element = parent.ownerDocument.createElement(tag);
        element.className = className;
        parent.append(element);
        return element;
    };
    const grid = add(root, 'div', 'ona-grid');
    const under = add(root, 'canvas', 'ona-layer');
    const stage = add(root, 'div', 'ona-layer');
    const over = add(root, 'canvas', 'ona-layer ona-names');
    root.style.backgroundColor = look.background;
    grid.style.backgroundImage = `linear-gradient(${look.grid} 1px, transparent 1px), linear-gradient(90deg, ${look.grid} 1px, transparent 1px)`;

    // ---------------- what is shown
    let shown = { network: 'all', looks: new Map(), chosen: null };
    let near = null;      // the ids with full colours while somebody is chosen
    let pointed = null;   // the person under the pointer
    let room = { left: 0, top: 0, right: 0, bottom: 0 };
    let scale = 1;        // the pixels of a unit of the places, when everything fits
    let whole = { x: 0.5, y: 0.5, angle: 0, ratio: 1 };   // the camera, when everything fits
    let stopped = false;

    const lineOf = new Map(lines.map(line => [line.id, line]));
    const isChosenLine = function(line) {
        const { chosen } = shown;
        return !!chosen && (chosen.line ? chosen.line === line.id : touches(line, chosen.person));
    };
    const lineColour = function(line) {
        const colours = look.lines[line.network];
        return !shown.chosen ? colours.normal : isChosenLine(line) ? colours.chosen : colours.other;
    };
    const isOther = id => !!near && !near.has(id);
    const small = Math.max(0.5, unit);
    // sigma makes the sizes smaller with the root of the zoom
    const onScreen = size => size * scale * Math.sqrt(whole.ratio);
    const lookOf = id => shown.looks.get(id) || { size: look.sizes.same, colour: look.people.same, community: null };
    const sizeOfPerson = id => Math.max(2, onScreen(lookOf(id).size * unit));

    // ---------------- sigma
    const graph = new Graph({ multi: true, type: 'undirected' });
    people.forEach(({ id }) => graph.addNode(id, Object.assign({ id }, places.get(id))));
    lines.forEach(line => graph.addEdgeWithKey(line.id, line.source, line.target, line));

    const bend = line => (line.network === 'discussions' ? look.lines.bend : -look.lines.bend);
    // sigma's "spread" would bend the lines again when one of the two is hidden
    const path = Object.assign({}, pathCurved({ segments: lines.length > 5000 ? 8 : 20 }), { spread: undefined });
    const sigma = new Sigma(graph, stage, {
        primitives: {
            nodes: {
                variables: { outline: { type: 'color', default: look.people.outline } },
                layers: [layerBorder({ borders: [
                    { size: look.people.outlineWidth, mode: 'pixels', color: { attribute: 'outline' } },
                    { fill: true, size: 0, color: { attribute: 'color' } }
                ] })]
            },
            edges: {
                variables: { between: { type: 'color', default: TRANSPARENT } },
                paths: [path],
                extremities: [extremityArrow({ lengthRatio: 4.5, widthRatio: 3.8 })],
                // What is between two dashes: nothing, or the colour of the
                // line, which makes it continuous
                layers: [layerDashed({ dashSize: { value: look.lines.dash, mode: 'pixels' }, gapSize: { value: look.lines.space, mode: 'pixels' }, gapColor: { attribute: 'between' } })]
            }
        },
        styles: {
            nodes: {
                x: { attribute: 'x' },
                y: { attribute: 'y' },
                size: person => sizeOfPerson(person.id),
                color: person => (isOther(person.id) ? look.people.other : lookOf(person.id).colour),
                outline: person => (isOther(person.id) ? look.people.otherOutline : look.people.outline),
                labelVisibility: 'hidden',
                cursor: 'pointer'
            },
            edges: {
                path: 'curved',
                curvature: bend,
                cursor: 'pointer',
                size: line => widthOf(look, line.weight) * small * Math.sqrt(whole.ratio),
                visibility: line => (isIn(line, shown.network) ? 'visible' : 'hidden'),
                color: lineColour,
                between: line => (line.network === 'changes' ? TRANSPARENT : lineColour(line)),
                head: line => (line.network === 'discussions' && line.there ? 'arrow' : 'none'),
                tail: line => (line.network === 'discussions' && line.back ? 'arrow' : 'none'),
                depth: line => (isChosenLine(line) ? 'topEdges' : 'edges')
            },
            stage: { background: 'transparent' }
        },
        settings: {
            renderLabels: false,
            itemSizesReference: 'screen',
            minEdgeThickness: 0.8,
            enableEdgeEvents: true,
            enableCameraRotation: false,
            // One finger and the wheel alone move the page; two fingers, and
            // the wheel with Ctrl or Cmd, move the drawing
            gestureTarget: 'shared',
            sharedGestureWheelMessage: words.wheel,
            sharedGestureAppleWheelMessage: words.appleWheel,
            sharedGestureTouchMessage: words.touch,
            nodePickingPadding: 5,
            edgePickingPadding: 4,
            stagePadding: 0,
            minCameraRatio: 0.03
        }
    });
    sigma.setCustomBBox(box);

    // ---------------- the places of the pixels
    const pixelOf = point => sigma.graphToViewport(point);
    const pointAt = pixel => sigma.viewportToGraph(pixel);
    // The same curve as sigma's, which doesn't say where its points are
    const pixelOfLine = function(id, share = 0.5) {
        const line = lineOf.get(id);
        const a = places.get(line.source);
        const b = places.get(line.target);
        const middle = { x: (a.x + b.x) / 2 - (b.y - a.y) * bend(line), y: (a.y + b.y) / 2 + (b.x - a.x) * bend(line) };
        const rest = 1 - share;
        const mix = axis => rest * rest * a[axis] + 2 * rest * share * middle[axis] + share * share * b[axis];
        return pixelOf({ x: mix('x'), y: mix('y') });
    };

    // ---------------- the camera that shows everything
    const measure = function() {
        const { width, height } = sigma.getDimensions();
        const middle = { x: 0.5, y: 0.5, angle: 0, ratio: 1 };
        const corners = [{ x: box.x[0], y: box.y[0] }, { x: box.x[1], y: box.y[1] }].map(point => sigma.graphToViewport(point, { cameraState: middle }));
        const [wide, high] = ['x', 'y'].map(axis => Math.abs(corners[1][axis] - corners[0][axis]) || 1);
        const MARGIN = 10;
        // The last name below the network needs a line of text
        const free = { left: room.left + MARGIN, right: width - room.right - MARGIN, top: room.top + MARGIN, bottom: height - room.bottom - MARGIN - look.names.size };
        const ratio = Math.max(wide / Math.max(80, free.right - free.left), high / Math.max(80, free.bottom - free.top));
        const centre = sigma.viewportToFramedGraph({ x: width - (free.left + free.right) / 2, y: height - (free.top + free.bottom) / 2 }, { cameraState: Object.assign({}, middle, { ratio }) });
        whole = { x: centre.x, y: centre.y, angle: 0, ratio };
        scale = wide / (box.x[1] - box.x[0]) / ratio;
        sigma.setSetting('maxCameraRatio', ratio * 1.3);
        sigma.setSetting('minCameraRatio', ratio * 0.04);
    };
    const isWhole = function() {
        const now = sigma.getCamera().getState();
        return Math.abs(now.x - whole.x) < 0.001 && Math.abs(now.y - whole.y) < 0.001 && Math.abs(now.ratio / whole.ratio - 1) < 0.001;
    };
    const redraw = () => sigma.refresh({ skipIndexation: true });
    // After a change of the room: who looks at everything goes on to do so
    const measureAgain = function() {
        const was = isWhole();
        measure();
        if (was) sigma.getCamera().setState(whole);
        redraw();
    };

    // ---------------- the names, the numbers of the communities, the ring
    const pen = over.getContext('2d');
    const underPen = under.getContext('2d');
    const widths = new Map();
    const wideOf = function(text) {
        if (!widths.has(text)) widths.set(text, pen.measureText(text).width);
        return widths.get(text);
    };
    const nameOf = new Map(people.map(({ id, name }) => [id, shorten(name)]));
    let written = [];
    let order = [];
    const setOrder = function() {
        const weights = new Map();
        lines.forEach(function(line) {
            if (!isIn(line, shown.network)) return;
            [line.source, line.target].forEach(id => weights.set(id, (weights.get(id) || 0) + line.weight));
        });
        const { chosen } = shown;
        const ends = chosen && chosen.line ? [lineOf.get(chosen.line).source, lineOf.get(chosen.line).target] : chosen ? [chosen.person] : [];
        const rank = id => (ends.includes(id) ? 0 : near && near.has(id) ? 1 : 2);
        const value = id => (Number.isFinite(lookOf(id).value) ? lookOf(id).value : -1);
        order = people.map(({ id }) => ({ id, first: ends.includes(id), rank: rank(id), value: value(id), weight: weights.get(id) || 0 }))
            .sort((a, b) => a.rank - b.rank || b.value - a.value || b.weight - a.weight || (a.id < b.id ? -1 : 1));
    };
    const fitCanvas = function(canvas, context, { width, height }) {
        const dots = root.ownerDocument.defaultView.devicePixelRatio || 1;
        if (canvas.width !== Math.round(width * dots) || canvas.height !== Math.round(height * dots)) {
            canvas.width = Math.round(width * dots);
            canvas.height = Math.round(height * dots);
        }
        context.setTransform(dots, 0, 0, dots, 0, 0);
        context.clearRect(0, 0, width, height);
    };
    const drawOver = function() {
        const size = sigma.getDimensions();
        const zoom = Math.sqrt(whole.ratio / sigma.getCamera().ratio);
        // The grid moves with the drawing
        const middle = pixelOf({ x: 0, y: 0 });
        let step = 28 * whole.ratio / sigma.getCamera().ratio;
        while (step < 18) step *= 2;
        while (step > 56) step /= 2;
        grid.style.backgroundSize = step + 'px ' + step + 'px';
        grid.style.backgroundPosition = middle.x + 'px ' + middle.y + 'px';
        // The ring
        fitCanvas(under, underPen, size);
        if (ring.length) {
            underPen.beginPath();
            ring.map(pixelOf).forEach((point, i) => (i ? underPen.lineTo(point.x, point.y) : underPen.moveTo(point.x, point.y)));
            underPen.closePath();
            underPen.setLineDash([1, 6]);
            underPen.lineCap = 'round';
            underPen.lineWidth = 1.5;
            underPen.strokeStyle = look.ring;
            underPen.stroke();
        }
        // A second circle around the person chosen
        const { chosen } = shown;
        if (chosen && chosen.person) {
            const pixel = pixelOf(places.get(chosen.person));
            underPen.beginPath();
            underPen.arc(pixel.x, pixel.y, Math.max(2, lookOf(chosen.person).size * unit * scale) * zoom + 4, 0, 2 * Math.PI);
            underPen.setLineDash([]);
            underPen.lineWidth = 2;
            underPen.strokeStyle = look.people.outline;
            underPen.stroke();
        }
        // The names
        fitCanvas(over, pen, size);
        pen.font = `${look.names.weight} ${look.names.size}px ${font}`;
        pen.textAlign = 'center';
        pen.textBaseline = 'middle';
        pen.lineJoin = 'round';
        const numbers = [];
        const all = order.map(function({ id, first }) {
            const pixel = pixelOf(places.get(id));
            const { size: units, community } = lookOf(id);
            const radius = Math.max(2, units * unit * scale) * zoom;
            let text = nameOf.get(id);
            if (community) {
                // The number of the community, in the circle or, when it is
                // too small, after the name: colour is never the only sign
                if (radius >= look.names.size * 0.62) numbers.push({ id, x: pixel.x, y: pixel.y, text: String(community) });
                else text += ' (' + community + ')';
            }
            return { id, x: pixel.x, y: pixel.y, radius, text, wide: wideOf(text), always: first || id === pointed };
        });
        const pointedFirst = pointed === null ? all : all.filter(p => p.id === pointed).concat(all.filter(p => p.id !== pointed));
        written = chooseNames(pointedFirst, { width: size.width, height: size.height, line: look.names.size + 3, covers: covers() });
        pen.strokeStyle = look.background;
        pen.lineWidth = 3;
        written.concat(numbers).forEach(function(name) {
            if (!numbers.includes(name)) pen.strokeText(name.text, name.x, name.y);
            pen.fillStyle = isOther(name.id) ? look.names.other : look.names.colour;
            pen.fillText(name.text, name.x, name.y);
        });
    };
    sigma.on('afterRender', drawOver);

    // ---------------- choosing
    sigma.on('clickNode', event => onChoose({ person: event.node }));
    sigma.on('clickEdge', event => onChoose({ line: event.edge }));
    sigma.on('clickStage', () => onChoose(null));
    sigma.on('enterNode', function(event) { pointed = event.node; drawOver(); });
    sigma.on('leaveNode', function() { pointed = null; drawOver(); });

    // ---------------- the size of the element
    let last = '';
    const watcher = new ResizeObserver(function() {
        const now = root.clientWidth + ' ' + root.clientHeight;
        if (stopped || now === last || !root.clientWidth || !root.clientHeight) return;
        last = now;
        sigma.resize();
        measureAgain();
    });

    setOrder();
    sigma.refresh();
    measure();
    sigma.getCamera().setState(whole);
    redraw();
    last = root.clientWidth + ' ' + root.clientHeight;
    watcher.observe(root);
    // The names are measured with the font of the page: again when it is there
    const fonts = root.ownerDocument.fonts;
    if (fonts && fonts.load) {
        fonts.load(`${look.names.weight} ${look.names.size}px ${font}`).then(function() {
            if (stopped) return;
            widths.clear();
            drawOver();
        }, () => {});
    }

    return {
        show: function(next) {
            shown = Object.assign({}, shown, next);
            const { chosen } = shown;
            near = null;
            if (chosen) {
                near = new Set(chosen.person ? [chosen.person] : []);
                lines.forEach(line => { if (isIn(line, shown.network) && isChosenLine(line)) near.add(line.source).add(line.target); });
            }
            setOrder();
            redraw();
        },
        setRoom: function(next) {
            if (['left', 'top', 'right', 'bottom'].every(side => next[side] === room[side])) return;
            room = next;
            measureAgain();
        },
        // When what is over the drawing has changed (covers)
        placeNames: () => { if (!stopped) drawOver(); },
        zoomIn: () => sigma.getCamera().zoomIn(),
        zoomOut: () => sigma.getCamera().zoomOut(),
        fit: () => sigma.getCamera().animate(whole, { duration: 200 }),
        pixelOf,
        pointAt,
        pixelOfPerson: id => pixelOf(places.get(id)),
        pixelOfLine,
        radiusOf: id => Math.max(2, lookOf(id).size * unit * scale) * Math.sqrt(whole.ratio / sigma.getCamera().ratio),
        names: () => written,
        stop: function() {
            if (stopped) return;
            stopped = true;
            watcher.disconnect();
            sigma.kill();
            root.replaceChildren();
        }
    };
}
